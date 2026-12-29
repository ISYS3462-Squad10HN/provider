package squad10.group20.providerproperty;

import com.sun.net.httpserver.HttpServer;
import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.clients.admin.NewTopic;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.clients.producer.KafkaProducer;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.TopicPartition;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.apache.kafka.common.serialization.StringSerializer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.kafka.config.KafkaListenerEndpointRegistry;
import squad10.group20.providerproperty.config.ProviderAccess.Provider;
import squad10.group20.providerproperty.dto.Catalogue.*;
import squad10.group20.providerproperty.service.CatalogueService;
import squad10.group20.providerproperty.service.PmsListings;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;

@EnabledIfEnvironmentVariable(named = "PMS_TEST_KAFKA", matches = ".+")
class PmsDockerTest {
    private static final String RATING_REQUEST = "pms.rating.fixture.request";
    private static final String RATING_RESPONSE = "pms.rating.fixture.response";
    private static final String CP_REQUEST = "rs.cp.pp.provider-rooms.request";
    private static final String CP_REPLY = "rs.pp.cp.provider-rooms.reply";
    private static final String PROVIDER = "pms-fixture-hotel";
    private static final String EXPIRY = "2098-12-31T15:00:00Z";
    private static final List<String> TOPICS = List.of(PmsListings.PUBLISH, PmsListings.WITHDRAW, PmsListings.PUBLISHED,
            PmsListings.WITHDRAWN, RATING_REQUEST, RATING_RESPONSE, CP_REQUEST, CP_REPLY, "rs.cp.pp.room-search.request",
            "rs.pp.cp.room-search.reply", "rs.cp.pp.room-search.request.dlq", "rs.cp.pp.provider-rooms.request.dlq");
    private final ObjectMapper json = new ObjectMapper();
    private final HttpClient http = HttpClient.newHttpClient();
    private final ArrayDeque<ConsumerRecord<String, String>> buffered = new ArrayDeque<>();
    private String base;

    @Test
    void providerHttpWorksThroughPostgresAndKafka() throws Exception {
        String broker = System.getenv("PMS_TEST_KAFKA");
        String url = System.getenv("PROPERTY_TEST_JDBC_URL");
        String user = System.getenv("PROPERTY_TEST_DB_USER");
        String password = System.getenv("PROPERTY_TEST_DB_PASSWORD");
        String schema = "pms_test_" + UUID.randomUUID().toString().replace("-", "");
        var db = new JdbcTemplate(new DriverManagerDataSource(url, user, password));
        db.execute("CREATE SCHEMA " + schema);
        String jdbc = url + (url.contains("?") ? "&" : "?") + "currentSchema=" + schema;

        var account = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        account.createContext("/api/providers/me", exchange -> {
            String token = exchange.getRequestHeaders().getFirst("Authorization");
            String id = "Bearer fixture".equals(token) ? PROVIDER : "inactive";
            byte[] response = ("""
                    {"id":"%s","companyName":"Fixture Hotel","role":"PROVIDER_RECEPTIONIST",
                     "category":"HOTEL","logoUrl":"https://media.example/logo.png"}
                    """).formatted(id).getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, response.length);
            try (var body = exchange.getResponseBody()) { body.write(response); }
        });
        account.start();

        try (var admin = Admin.create(Map.of("bootstrap.servers", broker));
             var producer = new KafkaProducer<>(Map.of("bootstrap.servers", broker), new StringSerializer(), new StringSerializer());
             var peer = new KafkaConsumer<>(Map.of("bootstrap.servers", broker, "group.id", schema,
                     "enable.auto.commit", false), new StringDeserializer(), new StringDeserializer())) {
            var present = admin.listTopics().names().get(10, TimeUnit.SECONDS);
            var newTopics = TOPICS.stream().filter(topic -> !present.contains(topic))
                    .map(topic -> new NewTopic(topic, 3, (short) 1)).toList();
            if (!newTopics.isEmpty()) admin.createTopics(newTopics).all().get(15, TimeUnit.SECONDS);
            var peerTopics = List.of(PmsListings.PUBLISH, PmsListings.WITHDRAW, RATING_REQUEST, CP_REPLY)
                    .stream().flatMap(topic -> java.util.stream.IntStream.range(0, 3)
                            .mapToObj(partition -> new TopicPartition(topic, partition))).toList();
            peer.assign(peerTopics);
            peer.seekToEnd(peerTopics);
            peerTopics.forEach(peer::position);

            try (var app = new SpringApplicationBuilder(PropertyApplication.class).run(
                    "--server.port=0", "--spring.kafka.bootstrap-servers=" + broker,
                    "--spring.kafka.consumer.group-id=" + schema, "--spring.kafka.consumer.auto-offset-reset=latest",
                    "--property.database.directory=" + jdbc, "--property.database.jp=" + jdbc, "--property.database.kr=" + jdbc,
                    "--property.database.username=" + user, "--property.database.password=" + password,
                    "--property.prices.jpy-per-usd=150", "--property.prices.krw-per-usd=1300",
                    "--property.public-url=https://media.example", "--property.account-url=http://127.0.0.1:" + account.getAddress().getPort(),
                    "--property.pms.enabled=true", "--property.pms.squad-code=10", "--property.pms.peer-squad-code=9",
                    "--property.pms.rating-request=" + RATING_REQUEST, "--property.pms.rating-response=" + RATING_RESPONSE,
                    "--property.pms.entitlements." + PROVIDER + "=" + EXPIRY, "--logging.level.org.apache.kafka=WARN")) {
                base = "http://127.0.0.1:" + app.getEnvironment().getProperty("local.server.port");
                var registry = app.getBean(KafkaListenerEndpointRegistry.class);
                long readyBy = System.nanoTime() + Duration.ofSeconds(20).toNanos();
                while (registry.getListenerContainers().stream().anyMatch(c -> c.getAssignedPartitions() == null
                        || c.getAssignedPartitions().isEmpty()) && System.nanoTime() < readyBy) Thread.sleep(100);
                assertTrue(registry.getListenerContainers().stream().allMatch(c -> c.getAssignedPartitions() != null
                        && !c.getAssignedPartitions().isEmpty()));

                var catalogue = app.getBean(CatalogueService.class);
                var owner = new Provider(PROVIDER, "Fixture Hotel", "PROVIDER_RECEPTIONIST", "HOTEL", "https://media.example/logo.png");
                catalogue.syncProvider("JP", owner);
                var branch = catalogue.saveBranch("JP", PROVIDER, null, new BranchInput("Tokyo", "1 Fixture St", "JP-TYO"));
                var room = catalogue.saveRoom("JP", PROVIDER, branch.branchId(), null,
                        new RoomInput("Double", "DOUBLE_BED", "A room", true, 3, 2, new BigDecimal("12000"),
                                "JPY", List.of("FREE_WIFI"), null));
                byte[] png = java.util.Base64.getDecoder().decode(
                        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+U1c0AAAAASUVORK5CYII=");
                var cover = catalogue.addImage("JP", PROVIDER, room.roomId(), new ImageUpload(png, "image/png", "Cover"));
                catalogue.addImage("JP", PROVIDER, room.roomId(), new ImageUpload(png, "image/png", "Room"));
                String path = "/api/catalogue/pms/JP/rooms/" + room.roomId() + "/requests/";
                var publishId = UUID.randomUUID();
                String input = """
                        {"description":"Public description","website":"https://hotel.example","phone":"+81 3 5555 1234"}
                        """;
                assertEquals(202, call(path + publishId + "/publish", input, "fixture").statusCode());
                var publish = take(peer, PmsListings.PUBLISH);
                var body = json.readTree(publish.value());
                assertEquals(room.roomId(), publish.key());
                assertEquals(publishId.toString(), body.path("correlationId").asText());
                assertEquals(PmsListings.PUBLISH, body.path("type").asText());
                assertEquals(PmsListings.PUBLISHED, body.path("replyTo").asText());
                assertEquals("PP", body.path("source").asText());
                assertEquals("10", body.path("squadCode").asText());
                assertEquals(1, body.path("version").asInt());
                assertEquals(1, body.path("attempt").asInt());
                assertEquals("JP-TYO", body.at("/payload/branch/city/cityCode").asText());
                assertEquals(cover.url(), body.at("/payload/imageUrls/0").asText());
                assertEquals(8000, body.at("/payload/basePricePerNight").asInt());
                assertEquals("2098-12-31", body.at("/payload/subscriptionValidTo").asText());
                assertEquals(1, body.at("/payload/listingVersion").asInt());
                assertEquals(202, call(path + publishId + "/publish", input, "fixture").statusCode());
                assertEquals(409, call(path + publishId + "/publish", "{\"description\":\"Different\"}", "fixture").statusCode());
                assertEquals(404, call(path + publishId, null, "other").statusCode());

                var withdrawId = UUID.randomUUID();
                assertEquals(202, call(path + withdrawId + "/withdraw", "{\"reason\":\"Owner request\"}", "fixture").statusCode());
                var withdraw = take(peer, PmsListings.WITHDRAW);
                assertEquals(room.roomId(), withdraw.key());
                assertEquals(2, json.readTree(withdraw.value()).at("/payload/listingVersion").asInt());
                reply(producer, PmsListings.WITHDRAWN, withdraw.key(), withdrawId.toString(),
                        "SUCCESS", "{\"listingVersion\":2,\"pmsListingId\":\"fixture-listing\",\"state\":\"PUBLISHED\"}", null);
                reply(producer, PmsListings.WITHDRAWN, withdraw.key(), withdrawId.toString(),
                        "SUCCESS", "{\"listingVersion\":2,\"pmsListingId\":\"fixture-listing\",\"state\":\"WITHDRAWN\"}", null);
                assertEquals("WITHDRAWN", settled(path + withdrawId).at("/response/payload/state").asText());
                reply(producer, PmsListings.PUBLISHED, publish.key(), publishId.toString(),
                        "SUCCESS", "{\"listingVersion\":1,\"pmsListingId\":\"fixture-listing\",\"state\":\"PUBLISHED\"}", null);
                reply(producer, PmsListings.PUBLISHED, publish.key(), publishId.toString(),
                        "ERROR", "null", "STALE_LISTING_VERSION");
                assertEquals("PUBLISHED", settled(path + publishId).at("/response/payload/state").asText());
                assertEquals("WITHDRAWN", settled(path + withdrawId).at("/response/payload/state").asText());
                var rejectedId = UUID.randomUUID();
                assertEquals(202, call(path + rejectedId + "/publish", input, "fixture").statusCode());
                take(peer, PmsListings.PUBLISH);
                reply(producer, PmsListings.PUBLISHED, publish.key(), rejectedId.toString(),
                        "ERROR", "null", "STALE_LISTING_VERSION");
                assertEquals("STALE_LISTING_VERSION", settled(path + rejectedId).at("/response/error/code").asText());

                var unauthorised = call("/api/catalogue/pms/ratings", null, "other");
                assertEquals(403, unauthorised.statusCode());
                var ratingCall = http.sendAsync(request("/api/catalogue/pms/ratings", null, "fixture"), HttpResponse.BodyHandlers.ofString());
                var rating = json.readTree(take(peer, RATING_REQUEST).value());
                var retry = json.readTree(take(peer, RATING_REQUEST).value());
                assertEquals(rating.path("correlationId"), retry.path("correlationId"));
                assertEquals(2, retry.path("attempt").asInt());
                assertEquals(PROVIDER, retry.at("/payload/providerIds/0").asText());
                reply(producer, RATING_RESPONSE, retry.path("correlationId").asText(), retry.path("correlationId").asText(),
                        "SUCCESS", """
                        {"summaries":[{"providerId":"%s","partnerSquadCode":"9","overallAverage":4.5,
                        "reviewCount":2,"asOf":"2026-12-29T00:00:00Z"},{"providerId":"%s","partnerSquadCode":"11",
                        "overallAverage":null,"reviewCount":0,"asOf":"2026-12-29T00:00:00Z"}],
                        "missingSources":[{"providerId":"%s","partnerSquadCode":"12"}]}
                        """.formatted(PROVIDER, PROVIDER, PROVIDER), null);
                var rated = ratingCall.get(10, TimeUnit.SECONDS);
                assertEquals(200, rated.statusCode(), rated.body());
                assertEquals("no-store", rated.headers().firstValue("Cache-Control").orElseThrow());
                var ratings = json.readTree(rated.body());
                assertEquals(2, ratings.at("/summaries/0/reviewCount").asInt());
                assertEquals(0, ratings.at("/summaries/1/reviewCount").asInt());
                assertEquals("12", ratings.at("/missingSources/0/partnerSquadCode").asText());

                var timedOut = http.sendAsync(request("/api/catalogue/pms/ratings", null, "fixture"), HttpResponse.BodyHandlers.ofString());
                for (int attempt = 1; attempt <= 3; attempt++) {
                    assertEquals(attempt, json.readTree(take(peer, RATING_REQUEST).value()).path("attempt").asInt());
                }
                assertEquals(503, timedOut.get(10, TimeUnit.SECONDS).statusCode());

                String correlation = UUID.randomUUID().toString();
                var cpRequest = new ProducerRecord<>(CP_REQUEST, room.roomId(), "{\"providerId\":\"" + PROVIDER + "\"}");
                Map.of("correlationId", correlation, "idempotencyKey", correlation, "replyTo", CP_REPLY,
                        "sentAt", Instant.now().toString()).forEach((key, value) ->
                            cpRequest.headers().add(key, value.getBytes(StandardCharsets.UTF_8)));
                producer.send(cpRequest).get(10, TimeUnit.SECONDS);
                var cpReply = take(peer, CP_REPLY);
                assertEquals(correlation, new String(cpReply.headers().lastHeader("correlationId").value(), StandardCharsets.UTF_8));
                assertEquals("SUCCESS", json.readTree(cpReply.value()).path("status").asText());

                assertEquals(204, http.send(HttpRequest.newBuilder(URI.create(base + "/api/catalogue/JP/rooms/" + room.roomId()))
                        .header("Authorization", "Bearer fixture").DELETE().build(), HttpResponse.BodyHandlers.ofString()).statusCode());
                var automatic = take(peer, PmsListings.WITHDRAW, Duration.ofSeconds(40));
                assertEquals(room.roomId(), automatic.key());
                assertEquals(4, json.readTree(automatic.value()).at("/payload/listingVersion").asInt());
            }
        } finally {
            account.stop(0);
            db.execute("DROP SCHEMA " + schema + " CASCADE");
        }
    }

    private ConsumerRecord<String, String> take(KafkaConsumer<String, String> peer, String topic) {
        return take(peer, topic, Duration.ofSeconds(12));
    }

    private ConsumerRecord<String, String> take(KafkaConsumer<String, String> peer, String topic, Duration timeout) {
        long deadline = System.nanoTime() + timeout.toNanos();
        do {
            var previous = buffered.stream().filter(record -> topic.equals(record.topic())).findFirst();
            if (previous.isPresent()) {
                buffered.remove(previous.get());
                return previous.get();
            }
            peer.poll(Duration.ofMillis(200)).forEach(buffered::add);
        } while (System.nanoTime() < deadline);
        throw new AssertionError("No record for " + topic);
    }

    private void reply(KafkaProducer<String, String> producer, String topic, String key, String correlation,
            String status, String payload, String error) throws Exception {
        var body = json.createObjectNode().put("type", topic).put("source", "PMS").put("squadCode", "9")
                .put("version", 1).put("messageId", UUID.randomUUID().toString()).put("correlationId", correlation)
                .put("sentAt", Instant.now().toString()).put("status", status);
        body.set("payload", json.readTree(payload));
        if (error != null) body.putObject("error").put("code", error);
        producer.send(new ProducerRecord<>(topic, key, json.writeValueAsString(body))).get(10, TimeUnit.SECONDS);
    }

    private JsonNode settled(String path) throws Exception {
        long deadline = System.nanoTime() + Duration.ofSeconds(10).toNanos();
        do {
            var result = call(path, null, "fixture");
            if (result.statusCode() == 200) {
                JsonNode status = json.readTree(result.body());
                if (status.hasNonNull("response")) return status;
                assertTrue(status.path("superseded").asBoolean(), result.body());
            } else {
                assertEquals(202, result.statusCode(), result.body());
            }
            Thread.sleep(100);
        } while (System.nanoTime() < deadline);
        throw new AssertionError("No acknowledgement for " + path);
    }

    private HttpResponse<String> call(String path, String body, String token) throws Exception {
        return http.send(request(path, body, token), HttpResponse.BodyHandlers.ofString());
    }

    private HttpRequest request(String path, String body, String token) {
        var builder = HttpRequest.newBuilder(URI.create(base + path)).header("Authorization", "Bearer " + token)
                .timeout(Duration.ofSeconds(25));
        return (body == null ? builder.GET() : builder.header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body))).build();
    }
}
