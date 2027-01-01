package squad10.group20.providerproperty;

import com.sun.net.httpserver.HttpServer;
import com.zaxxer.hikari.HikariDataSource;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import static org.junit.jupiter.api.Assertions.*;

/** The whole service over real HTTP and PostgreSQL. Account and Booking use HTTP stand-ins. */
@EnabledIfEnvironmentVariable(named = "PROPERTY_TEST_JDBC_URL", matches = ".+")
@SpringBootTest(classes = PropertyApplication.class, webEnvironment = WebEnvironment.RANDOM_PORT)
class CatalogueAppTest {
    private static final String RUN = UUID.randomUUID().toString().replace("-", "");
    private static final java.util.Set<String> PENDING_ROOMS = java.util.concurrent.ConcurrentHashMap.newKeySet();
    private static final java.util.Set<String> KNOWN_PROVIDERS = java.util.concurrent.ConcurrentHashMap.newKeySet();
    private static final java.util.Set<String> REOPENED_ROOMS = java.util.concurrent.ConcurrentHashMap.newKeySet();
    private static final HttpServer DEPENDENCIES = dependencies();
    private static final HttpClient HTTP = HttpClient.newHttpClient();
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String ROOM = """
            {"name":"Double","roomType":"DOUBLE_BED","sharedOnPartnerSites":false,"listedQuantity":5,"maxGuests":2,
            "nightlyPrice":12000,"currency":"JPY","amenities":["FREE_WIFI","KITCHEN"]}""";

    @Value("${local.server.port}") int port;
    @Autowired Map<String, HikariDataSource> databases;
    private String branch;
    private String room;

    record Answer(int status, JsonNode body, HttpResponse<byte[]> raw) {
        String text(String field) { return body.path(field).asString(); }
    }

    @DynamicPropertySource
    static void settings(DynamicPropertyRegistry registry) {
        String url = System.getenv("PROPERTY_TEST_JDBC_URL");
        String separator = url.contains("?") ? "&" : "?";
        for (String part : new String[] {"directory", "jp", "kr"}) {
            admin().execute("CREATE SCHEMA app_" + part + "_" + RUN);
            registry.add("property.database." + part, () -> url + separator + "currentSchema=app_" + part + "_" + RUN);
        }
        registry.add("property.database.username", () -> System.getenv("PROPERTY_TEST_DB_USER"));
        registry.add("property.database.password", () -> System.getenv("PROPERTY_TEST_DB_PASSWORD"));
        registry.add("property.prices.jpy-per-usd", () -> "150");
        registry.add("property.prices.krw-per-usd", () -> "1400");
        registry.add("property.account-url", () -> "http://127.0.0.1:" + DEPENDENCIES.getAddress().getPort());
        registry.add("BOOKING_URL", () -> "http://127.0.0.1:" + DEPENDENCIES.getAddress().getPort());
        registry.add("BOOKING_INTERNAL_KEY", () -> "property-test-booking-key");
        registry.add("property.internal-token", () -> "property-test-token");
        registry.add("property.frontend-origin", () -> "https://portal.example");
        registry.add("spring.kafka.listener.auto-startup", () -> "false");
    }

    @AfterAll static void cleanup() {
        DEPENDENCIES.stop(0);
        for (String part : new String[] {"directory", "jp", "kr"})
            admin().execute("DROP SCHEMA IF EXISTS app_" + part + "_" + RUN + " CASCADE");
    }

    private static JdbcTemplate admin() {
        return new JdbcTemplate(new DriverManagerDataSource(System.getenv("PROPERTY_TEST_JDBC_URL"),
                System.getenv("PROPERTY_TEST_DB_USER"), System.getenv("PROPERTY_TEST_DB_PASSWORD")));
    }

    private static HttpServer dependencies() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
            server.createContext("/api/providers/me", exchange -> {
                String token = exchange.getRequestHeaders().getFirst("Authorization").substring(7);
                String provider = "{\"id\":\"%s\",\"companyName\":%s,\"role\":\"%s\",\"category\":%s,\"phone\":\"+81\"}";
                int status = 200;
                String body = switch (token) {
                    case "owner", "other" -> provider.formatted(token, "\"Sakura\"", "PROVIDER_RECEPTIONIST", "\"HOTEL\"");
                    case "owner-without-category" -> provider.formatted("owner", "\"Sakura\"", "PROVIDER_RECEPTIONIST", "null");
                    case "new-without-category" -> provider.formatted("new", "\"Sakura\"", "PROVIDER_RECEPTIONIST", "null");
                    case "unnamed" -> provider.formatted("unnamed", "null", "PROVIDER_RECEPTIONIST", "\"HOTEL\"");
                    case "customer" -> provider.formatted("c", "\"C\"", "CUSTOMER", "null");
                    case "html" -> "<html>";
                    default -> KNOWN_PROVIDERS.contains(token)
                            ? provider.formatted(token, "\"Sakura\"", "PROVIDER_RECEPTIONIST", "\"HOTEL\"") : "{}";
                };
                if (token.startsWith("status-")) status = Integer.parseInt(token.substring(7));
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", token.equals("html") ? "text/html" : "application/json");
                exchange.sendResponseHeaders(status, bytes.length);
                exchange.getResponseBody().write(bytes);
                exchange.close();
            });
            server.createContext("/internal/room-archive/reopen", exchange -> {
                try (exchange) {
                    if (!"property-test-booking-key".equals(exchange.getRequestHeaders().getFirst("X-Internal-Key"))) {
                        exchange.sendResponseHeaders(403, -1);
                        return;
                    }
                    var roomIds = JSON.readTree(exchange.getRequestBody().readAllBytes()).path("roomIds");
                    roomIds.forEach(id -> REOPENED_ROOMS.add(id.asString()));
                    exchange.sendResponseHeaders(204, -1);
                }
            });
            server.createContext("/internal/room-archive", exchange -> {
                try (exchange) {
                    if (!"property-test-booking-key".equals(exchange.getRequestHeaders().getFirst("X-Internal-Key"))) {
                        exchange.sendResponseHeaders(403, -1);
                        return;
                    }
                    var roomIds = JSON.readTree(exchange.getRequestBody().readAllBytes()).path("roomIds");
                    for (var room : roomIds) {
                        if (PENDING_ROOMS.contains(room.asString())) {
                            exchange.sendResponseHeaders(409, -1);
                            return;
                        }
                    }
                    exchange.sendResponseHeaders(204, -1);
                }
            });
            server.start();
            return server;
        } catch (IOException exception) {
            throw new IllegalStateException(exception);
        }
    }

    private Answer send(String token, String method, String path, String type, byte[] body) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .method(method, body == null ? BodyPublishers.noBody() : BodyPublishers.ofByteArray(body))
                .header("Content-Type", type);
        if (token != null) request.header("Authorization", "Bearer " + token);
        var response = HTTP.send(request.build(), BodyHandlers.ofByteArray());
        String kind = response.headers().firstValue("Content-Type").orElse("");
        return new Answer(response.statusCode(), kind.contains("json") ? JSON.readTree(response.body()) : JSON.readTree("{}"), response);
    }

    private Answer send(String token, String method, String path, String body) throws Exception {
        return send(token, method, "/api/catalogue/JP" + path, "application/json", body == null ? null : body.getBytes(StandardCharsets.UTF_8));
    }

    private Answer upload(String token, String path, String type, byte[] content) throws Exception {
        var body = new ByteArrayOutputStream();
        body.write(("--b\r\nContent-Disposition: form-data; name=\"file\"; filename=\"a\"\r\nContent-Type: " + type + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        body.write(content);
        body.write("\r\n--b--\r\n".getBytes(StandardCharsets.UTF_8));
        return send(token, "POST", "/api/catalogue/JP" + path, "multipart/form-data; boundary=b", body.toByteArray());
    }

    private static byte[] picture() throws IOException {
        var output = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(64, 64, BufferedImage.TYPE_INT_RGB), "png", output);
        return output.toByteArray();
    }

    private String create(String path, String body, String id) throws Exception {
        Answer answer = send("owner", "POST", path, body);
        assertEquals(201, answer.status(), () -> answer.body().toString());
        return answer.text(id);
    }

    @BeforeEach void aBranchWithARoom() throws Exception {
        branch = create("/branches", "{\"name\":\"Namba\",\"address\":\"1 Street\",\"cityCode\":\"JP-OSA\"}", "branchId");
        room = create("/branches/" + branch + "/rooms", ROOM, "roomId");
    }

    private String discount(String name, String more) throws Exception {
        return create("/policies", "{\"packageName\":\"" + name + " " + UUID.randomUUID() + "\",\"discountPercentage\":10,\"active\":true" + more + "}", "policyId");
    }

    // ---- Who may do what

    /** `B`, `R`, `P` and `I` stand for the owner's branch, room, package and photo. */
    @ParameterizedTest
    @CsvSource(delimiter = '|', textBlock = """
            GET    | /branches/B |
            PUT    | /branches/B            | {"name":"Mine","address":"x","cityCode":"JP-TYO"}
            DELETE | /branches/B |
            GET    | /branches/B/rooms |
            POST   | /branches/B/rooms      | ROOM
            GET    | /rooms/R |
            PUT    | /rooms/R               | ROOM
            DELETE | /rooms/R |
            GET    | /rooms/R/inventory?from=2027-01-01&to=2027-01-02 |
            PUT    | /rooms/R/inventory     | [{"date":"2027-01-01","availableQuantity":0}]
            GET    | /policies/P |
            PUT    | /policies/P            | {"packageName":"Mine","discountPercentage":99,"active":false}
            PUT    | /policies/P/rooms      | {"roomIds":[]}
            PUT    | /rooms/R/images        | [{"imageId":"I"}]
            DELETE | /rooms/R/images/I |
            """)
    void anotherProviderCannotSeeOrChangeAnything(String method, String path, String body) throws Exception {
        String policy = discount("Winter", "");
        assertEquals(204, send("owner", "PUT", "/policies/" + policy + "/rooms", "{\"roomIds\":[\"" + room + "\"]}").status());
        String image = upload("owner", "/rooms/" + room + "/images", "image/png", picture()).text("imageId");
        // The other provider has a catalogue too, so the refusal isn't only "no catalogue yet".
        send("other", "POST", "/branches", "{\"name\":\"Other\",\"address\":\"x\",\"cityCode\":\"JP-TYO\"}");
        JsonNode before = send("owner", "GET", "/branches/" + branch + "/rooms", null).body();
        JsonNode policyBefore = send("owner", "GET", "/policies/" + policy, null).body();
        String target = path.replace("/B", "/" + branch).replace("/R", "/" + room).replace("/P", "/" + policy).replace("/I", "/" + image);
        String content = body == null ? null : body.equals("ROOM") ? ROOM : body.replace("\"I\"", "\"" + image + "\"");

        assertEquals(404, send("other", method, target, content).status());

        assertEquals(before, send("owner", "GET", "/branches/" + branch + "/rooms", null).body());
        assertEquals(policyBefore, send("owner", "GET", "/policies/" + policy, null).body());
        assertEquals("Namba", send("owner", "GET", "/branches/" + branch, null).text("name"));
        assertEquals(0, send("owner", "GET", "/rooms/" + room + "/inventory?from=2027-01-01&to=2027-01-02", null).body().size());
    }

    @Test void aRoomCannotUseAnotherProvidersPackageOrJoinTheirs() throws Exception {
        String policy = discount("Spring", "");
        String branchOfOther = send("other", "POST", "/branches", "{\"name\":\"Other\",\"address\":\"x\",\"cityCode\":\"JP-TYO\"}").text("branchId");
        String body = ROOM.replace("\"amenities\"", "\"policyId\":\"" + policy + "\",\"amenities\"");
        assertEquals(409, send("other", "POST", "/branches/" + branchOfOther + "/rooms", body).status());
        assertEquals(0, send("other", "GET", "/branches/" + branchOfOther + "/rooms", null).body().size());
        String roomOfOther = send("other", "POST", "/branches/" + branchOfOther + "/rooms", ROOM).text("roomId");
        // One room that isn't theirs stops the whole save.
        assertEquals(404, send("owner", "PUT", "/policies/" + policy + "/rooms",
                "{\"roomIds\":[\"" + room + "\",\"" + roomOfOther + "\"]}").status());
        assertTrue(send("owner", "GET", "/rooms/" + room, null).body().path("policyId").isMissingNode());
    }

    /** Only a refusal by Account means "sign in again". An outage there must not sign providers out. */
    @ParameterizedTest
    @CsvSource({"status-401,401", "status-403,401", "customer,403", "status-429,503", "status-500,503", "status-503,503", "html,503"})
    void saysWhyAProviderIsNotLetIn(String token, int status) throws Exception {
        Answer answer = send(token, "GET", "/branches", null);
        assertEquals(status, answer.status());
        assertFalse(answer.text("message").isBlank());
    }

    @Test void anAnswerWithoutAProviderIsRefused() throws Exception {
        assertEquals(401, send(null, "GET", "/branches", null).status());
        assertEquals(403, send("empty", "GET", "/branches", null).status());
    }

    @Test void onlyThePortalMayCallFromABrowser() throws Exception {
        for (var origin : Map.of("https://portal.example", 200, "https://evil.example", 403).entrySet()) {
            var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/catalogue/JP/branches"))
                    .method("OPTIONS", BodyPublishers.noBody()).header("Access-Control-Request-Method", "POST");
            request.header("Origin", origin.getKey());
            assertEquals(origin.getValue(), HTTP.send(request.build(), BodyHandlers.discarding()).statusCode());
        }
    }

    // ---- Unknown is not "no"

    @Test void aMissingCategoryKeepsTheStoredOne() throws Exception {
        assertEquals(201, send("owner-without-category", "POST", "/branches",
                "{\"name\":\"B\",\"address\":\"x\",\"cityCode\":\"JP-TYO\"}").status());
        String schema = "app_jp_" + RUN;
        assertEquals("HOTEL", admin().queryForObject("SELECT category FROM " + schema + ".property_provider WHERE provider_id='owner'", String.class));
    }

    @ParameterizedTest
    @CsvSource({"new-without-category,Complete the provider category first.", "unnamed,Complete the provider profile first."})
    void anUnfinishedProfileIsNamedAsTheReason(String token, String message) throws Exception {
        Answer answer = send(token, "POST", "/branches", "{\"name\":\"B\",\"address\":\"x\",\"cityCode\":\"JP-TYO\"}");
        assertEquals(400, answer.status());
        assertEquals(message, answer.text("message"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"sharedOnPartnerSites", "listedQuantity", "maxGuests", "nightlyPrice", "currency", "amenities", "roomType", "name"})
    void aMissingFieldIsRefusedAndNamed(String field) throws Exception {
        var body = (tools.jackson.databind.node.ObjectNode) JSON.readTree(ROOM);
        body.remove(field);
        Answer answer = send("owner", "PUT", "/rooms/" + room, body.toString());
        assertEquals(400, answer.status());
        assertEquals(field, answer.body().path("errors").path(0).path("field").asString());
        assertEquals(5, send("owner", "GET", "/rooms/" + room, null).body().path("listedQuantity").asInt());
    }

    // ---- Values at and past the limits

    static Stream<String> badRooms() {
        return Stream.of(ROOM.replace("12000", "-1"), ROOM.replace("12000", "10.5"), ROOM.replace("12000", "1e400000000"),
                ROOM.replace("12000", "1e-400000000"), ROOM.replace("JPY", "KRW"), ROOM.replace("DOUBLE_BED", "SOFA"),
                ROOM.replace(":5", ":-1"), ROOM.replace(":5", ":2147483648"), ROOM.replace(":5", ":10001"), ROOM.replace(":2,", ":101,"), ROOM.replace(":2,", ":0,"),
                ROOM.replace("KITCHEN", "FREE_WIFI"), ROOM.replace("KITCHEN", "POOL"), ROOM.replace("\"KITCHEN\"", "null"),
                ROOM.replace("Double", " "), ROOM.replace("Double", "x".repeat(121)), "null", "[]", "", "{");
    }

    @ParameterizedTest @MethodSource("badRooms")
    void aRoomWithABadValueIsRefusedAndNothingChanges(String body) throws Exception {
        JsonNode before = send("owner", "GET", "/rooms/" + room, null).body();
        Answer answer = send("owner", "PUT", "/rooms/" + room, body);
        assertEquals(400, answer.status());
        assertFalse(answer.text("message").isBlank());
        assertEquals(before, send("owner", "GET", "/rooms/" + room, null).body());
    }

    @Test void aRoomAtTheLimitsIsSavedExactly() throws Exception {
        String body = ROOM.replace("Double", "あ".repeat(120)).replace("12000", "999999999999").replace("\"amenities\"", "\"description\":\"" + "é".repeat(4000) + "\",\"amenities\"");
        assertEquals(200, send("owner", "PUT", "/rooms/" + room, body).status());
        JsonNode saved = send("owner", "GET", "/rooms/" + room, null).body();
        assertEquals("あ".repeat(120), saved.path("name").asString());
        assertEquals("é".repeat(4000), saved.path("description").asString());
        assertEquals(0, new java.math.BigDecimal("999999999999").compareTo(saved.path("nightlyPrice").decimalValue()));
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {"XX|/branches|", "JP|/rooms/R/inventory?from=2027-01-02&to=2027-01-01|",
            "JP|/rooms/R/inventory?from=2027-01-01&to=2028-01-03|", "JP|/rooms/R/inventory?from=soon&to=2027-01-01|from",
            "JP|/rooms/R/inventory?from=2027-01-01|to"})
    void badAddressesAreRefused(String country, String path, String field) throws Exception {
        Answer answer = send("owner", "GET", "/api/catalogue/" + country + path.replace("/R", "/" + room), "application/json", null);
        assertEquals(400, answer.status());
        assertFalse(answer.text("message").isBlank());
        if (field != null) assertEquals(field, answer.body().path("errors").path(0).path("field").asString());
    }

    @Test void availabilityIsSavedForAllDaysOrNone() throws Exception {
        String path = "/rooms/" + room + "/inventory";
        String range = path + "?from=2027-02-01&to=2027-02-03";
        assertEquals(409, send("owner", "PUT", path, "[{\"date\":\"2027-02-01\",\"availableQuantity\":1},{\"date\":\"2027-02-02\",\"availableQuantity\":6}]").status());
        assertEquals(400, send("owner", "PUT", path, "[{\"date\":\"2027-02-01\",\"availableQuantity\":1},{\"date\":\"2027-02-01\",\"availableQuantity\":2}]").status());
        assertEquals(400, send("owner", "PUT", path, "[null]").status());
        assertEquals(0, send("owner", "GET", range, null).body().size());
        assertEquals(204, send("owner", "PUT", path, "[{\"date\":\"2027-02-01\",\"availableQuantity\":0},{\"date\":\"2027-02-03\",\"availableQuantity\":5}]").status());
        JsonNode days = send("owner", "GET", range, null).body();
        assertEquals(2, days.size());
        assertEquals("2027-02-03", days.path(1).path("date").asString());
    }

    @Test void aBranchKeepsItsCountry() throws Exception {
        assertEquals(400, send("owner", "PUT", "/branches/" + branch, "{\"name\":\"N\",\"address\":\"x\",\"cityCode\":\"KR-SEL\"}").status());
        Answer moved = send("owner", "PUT", "/branches/" + branch, "{\"name\":\"N\",\"address\":\"x\",\"cityCode\":\"JP-TYO\"}");
        assertEquals("JP-TYO", moved.text("cityCode"));
        assertEquals("JPY", moved.text("currency"));
        assertTrue(send("owner", "GET", "/markets", null).body().size() > 1000);
    }

    // ---- Doing it twice

    @Test void failedArchiveReopensBooking() throws Exception {
        admin().execute("ALTER TABLE app_jp_" + RUN + ".property_room_archive ADD CONSTRAINT test_archive_failure CHECK (room_id <> '"
                + room + "')");
        try {
            assertTrue(send("owner", "DELETE", "/rooms/" + room, null).status() >= 400);
            assertTrue(REOPENED_ROOMS.remove(room));
            assertEquals(200, send("owner", "GET", "/rooms/" + room, null).status());
        } finally {
            admin().execute("ALTER TABLE app_jp_" + RUN + ".property_room_archive DROP CONSTRAINT test_archive_failure");
        }
    }

    @Test void pendingBookingBlocksArchive() throws Exception {
        PENDING_ROOMS.add(room);
        try {
            assertEquals(409, send("owner", "DELETE", "/rooms/" + room, null).status());
            assertEquals(409, send("owner", "DELETE", "/branches/" + branch, null).status());
            assertEquals(200, send("owner", "GET", "/rooms/" + room, null).status());
        } finally {
            PENDING_ROOMS.remove(room);
        }
    }

    @Test void archivingTwiceOrEditingAfterwardsFindsNothing() throws Exception {
        assertEquals(204, send("owner", "DELETE", "/rooms/" + room, null).status());
        assertEquals(404, send("owner", "DELETE", "/rooms/" + room, null).status());
        assertEquals(404, send("owner", "PUT", "/rooms/" + room, ROOM).status());
        assertEquals(404, upload("owner", "/rooms/" + room + "/images", "image/png", picture()).status());
        assertTrue(send("owner", "GET", "/rooms/archived", null).body().toString().contains(room));
        assertEquals(204, send("owner", "DELETE", "/branches/" + branch, null).status());
        assertEquals(404, send("owner", "DELETE", "/branches/" + branch, null).status());
        assertEquals(404, send("owner", "POST", "/branches/" + branch + "/rooms", ROOM).status());
    }

    @Test void aPackageThatEndedStaysEnded() throws Exception {
        String policy = discount("Summer", "");
        String ended = "{\"packageName\":\"Summer\",\"discountPercentage\":10,\"active\":false}";
        assertEquals(200, send("owner", "PUT", "/policies/" + policy, ended).status());
        assertEquals(409, send("owner", "PUT", "/policies/" + policy, ended.replace("false", "true")).status());
        assertEquals(409, send("owner", "PUT", "/policies/" + policy + "/rooms", "{\"roomIds\":[]}").status());
    }

    @ParameterizedTest
    @ValueSource(strings = {"\"discountPercentage\":0", "\"discountPercentage\":100.0001", "\"discountPercentage\":10,\"startsOn\":\"2027-02-02\",\"endsOn\":\"2027-02-01\"", "\"discountPercentage\":\"ten\""})
    void aPackageWithBadValuesIsRefused(String values) throws Exception {
        assertEquals(400, send("owner", "POST", "/policies", "{\"packageName\":\"Bad\",\"active\":true," + values + "}").status());
    }

    // ---- Photos

    @Test void aCaptionTheDatabaseCannotStoreIsABadRequest() throws Exception {
        String body = "--b\r\nContent-Disposition: form-data; name=\"caption\"\r\n\r\na\0b\r\n--b\r\nContent-Disposition: form-data; name=\"file\"; filename=\"a\"\r\nContent-Type: image/png\r\n\r\n";
        var bytes = new ByteArrayOutputStream();
        bytes.write(body.getBytes(StandardCharsets.UTF_8));
        bytes.write(picture());
        bytes.write("\r\n--b--\r\n".getBytes(StandardCharsets.UTF_8));
        assertEquals(400, send("owner", "POST", "/api/catalogue/JP/rooms/" + room + "/images", "multipart/form-data; boundary=b", bytes.toByteArray()).status());
    }

    @Test void portalUploadCanSavePhotoMetadata() throws Exception {
        String path = "/api/branches/" + branch + "/rooms/" + room + "/photos";
        var multipart = new ByteArrayOutputStream();
        multipart.write(("--b\r\nContent-Disposition: form-data; name=\"photos\"; filename=\"room.png\"\r\n"
                + "Content-Type: image/png\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        multipart.write(picture());
        multipart.write("\r\n--b--\r\n".getBytes(StandardCharsets.UTF_8));
        var upload = send("owner", "POST", path, "multipart/form-data; boundary=b", multipart.toByteArray());
        assertEquals(200, upload.status());
        String id = upload.body().path(0).path("id").asString();
        assertFalse(id.isBlank());

        byte[] order = ("{\"photos\":[{\"id\":\"" + id + "\",\"description\":\"Window view\"}]}")
                .getBytes(StandardCharsets.UTF_8);
        var saved = send("owner", "PUT", path, "application/json", order);
        assertEquals(200, saved.status());
        assertEquals(id, saved.body().path(0).path("id").asString());
        assertEquals("Window view", saved.body().path(0).path("description").asString());
    }

    @Test void photosKeepTheirOrderAndCaptions() throws Exception {
        String path = "/rooms/" + room + "/images";
        String first = upload("owner", path, "image/png", picture()).text("imageId");
        String second = upload("owner", path, "image/png", picture()).text("imageId");
        assertEquals(409, send("owner", "PUT", path, "[{\"imageId\":\"" + first + "\"}]").status());
        assertEquals(409, send("owner", "PUT", path, "[{\"imageId\":\"" + first + "\"},{\"imageId\":\"" + first + "\"}]").status());
        assertEquals(400, send("owner", "PUT", path, "[{\"imageId\":\"\"}]").status());
        assertEquals(400, send("owner", "PUT", path, "[{\"imageId\":\"a\",\"caption\":\"" + "c".repeat(501) + "\"}]").status());
        JsonNode ordered = send("owner", "PUT", path, "[{\"imageId\":\"" + second + "\",\"caption\":\"View\"},{\"imageId\":\"" + first + "\"}]").body();
        assertEquals(second, ordered.path(0).path("imageId").asString());
        assertEquals("View", ordered.path(0).path("caption").asString());
        assertEquals(204, send("owner", "DELETE", path + "/" + second, null).status());
        assertEquals(404, send("owner", "DELETE", path + "/" + second, null).status());
        String third = upload("owner", path, "image/png", picture()).text("imageId");
        JsonNode images = send("owner", "GET", "/rooms/" + room, null).body().path("images");
        assertEquals(first, images.path(0).path("imageId").asString());
        assertEquals(third, images.path(1).path("imageId").asString());
    }

    @Test void aPhotoIsPublicAndOnlyEverAPicture() throws Exception {
        String image = upload("owner", "/rooms/" + room + "/images", "image/png", picture()).text("imageId");
        Answer media = send(null, "GET", "/api/catalogue-media/JP/" + image, "application/json", null);
        assertEquals(200, media.status());
        assertArrayEquals(picture(), media.raw().body());
        assertEquals("nosniff", media.raw().headers().firstValue("X-Content-Type-Options").orElse(null));
        assertEquals(404, send(null, "GET", "/api/catalogue-media/KR/" + image, "application/json", null).status());
        for (String type : new String[] {"image/jpeg", "image/svg+xml", "text/html"})
            assertEquals(400, upload("owner", "/rooms/" + room + "/images", type, picture()).status());
        assertEquals(400, upload("owner", "/rooms/" + room + "/images", "image/png", "<script>".getBytes(StandardCharsets.UTF_8)).status());
        assertEquals(413, upload("owner", "/rooms/" + room + "/images", "image/png", new byte[5 * 1024 * 1024 + 1]).status());
    }

    // ---- Bugs found by the stress test of 24 December

    @ParameterizedTest
    @ValueSource(strings = {"/branches", "/rooms/R", "/policies"})
    void textTheDatabaseCannotStoreIsABadRequest(String path) throws Exception {
        String body = switch (path) {
            case "/branches" -> "{\"name\":\"a\\u0000b\",\"address\":\"x\",\"cityCode\":\"JP-TYO\"}";
            case "/policies" -> "{\"packageName\":\"a\\u0000b\",\"discountPercentage\":10,\"active\":true}";
            default -> ROOM.replace("Double", "a\\u0000b");
        };
        assertEquals(400, send("owner", path.equals("/rooms/R") ? "PUT" : "POST", path.replace("/R", "/" + room), body).status());
    }

    @Test
    void aDatabaseThatIsDownIsNoticedWithinSeconds() {
        databases.forEach((name, database) -> assertTrue(database.getConnectionTimeout() <= 5_000, name));
    }

    @Test
    void aQuantityMustBeAWholeNumber() throws Exception {
        for (String quantity : new String[] {"2.9", "\"4\"", "true"})
            assertEquals(400, send("owner", "PUT", "/rooms/" + room, ROOM.replace(":5", ":" + quantity)).status(), quantity);
        assertEquals(400, send("owner", "PUT", "/rooms/" + room, ROOM.replace("false", "1")).status());
    }

    @Test
    void aBrokenPictureIsRefused() throws Exception {
        assertEquals(400, upload("owner", "/rooms/" + room + "/images", "image/jpeg", new byte[] {(byte) 255, (byte) 216, (byte) 255}).status());
        assertEquals(400, upload("owner", "/rooms/" + room + "/images", "image/png", java.util.Arrays.copyOf(picture(), 12)).status());
        // The smallest real WebP picture, whole and cut off.
        byte[] webp = java.util.Base64.getDecoder().decode("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA");
        assertEquals(201, upload("owner", "/rooms/" + room + "/images", "image/webp", webp).status());
        assertEquals(400, upload("owner", "/rooms/" + room + "/images", "image/webp", java.util.Arrays.copyOf(webp, 32)).status());
    }

    @Test
    void aNewPackageCannotHaveEndedAlready() throws Exception {
        assertEquals(400, send("owner", "POST", "/policies", "{\"packageName\":\"Past\",\"discountPercentage\":10,\"active\":true,\"endsOn\":\""
                + LocalDate.now().minusDays(3) + "\"}").status());
        // A running one may still be ended this way.
        String policy = discount("Ends", "");
        assertEquals(200, send("owner", "PUT", "/policies/" + policy, "{\"packageName\":\"Ends " + policy + "\",\"discountPercentage\":10,\"active\":true,\"endsOn\":\""
                + LocalDate.now().minusDays(3) + "\"}").status());
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {"PATCH|/branches|application/json", "POST|/branches|text/plain", "GET|/nothing|application/json", "POST|/rooms/R/images|multipart/form-data; boundary=b"})
    void everyRefusalHasAMessage(String method, String path, String type) throws Exception {
        Answer answer = send("owner", method, "/api/catalogue/JP" + path.replace("/R", "/" + room), type, "--b--\r\n".getBytes(StandardCharsets.UTF_8));
        assertTrue(answer.status() >= 400 && answer.status() < 500);
        assertFalse(answer.text("message").isBlank());
    }

    // ---- Booking asks for a price and takes rooms

    private static final LocalDate CHECK_IN = LocalDate.now().plusDays(40);

    private Answer inventory(String key, String path, String body) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/internal/booking-inventory/" + path))
                .POST(BodyPublishers.ofString(body)).header("Content-Type", "application/json").header("X-Internal-Key", key).build();
        var response = HTTP.send(request, BodyHandlers.ofByteArray());
        return new Answer(response.statusCode(), response.body().length == 0 ? JSON.readTree("{}") : JSON.readTree(response.body()), response);
    }

    /** A stay that starts `from` days after CHECK_IN. */
    private String stay(int from, int nights, int quantity) {
        return "{\"providerId\":\"owner\",\"roomId\":\"" + room + "\",\"checkIn\":\"" + CHECK_IN.plusDays(from)
                + "\",\"checkOut\":\"" + CHECK_IN.plusDays(from + nights) + "\",\"quantity\":" + quantity + "}";
    }

    private int free(int from, int nights) throws Exception {
        Answer offer = inventory("property-test-booking-key", "quote", stay(from, nights, 1));
        assertEquals(200, offer.status());
        return offer.body().path("available").asInt();
    }

    private boolean hold(String id, String stay) throws Exception {
        Answer answer = inventory("property-test-booking-key", "hold", "{\"allocationId\":\"" + id + "\",\"country\":\"JP\",\"stay\":" + stay + "}");
        assertEquals(200, answer.status());
        return answer.body().asBoolean();
    }

    private void release(String id) throws Exception {
        assertEquals(204, inventory("property-test-booking-key", "release", "{\"allocationId\":\"" + id + "\",\"country\":\"JP\"}").status());
    }

    @Test void aHeldRoomIsTakenOnItsOwnNightsUntilItIsReleased() throws Exception {
        String id = UUID.randomUUID().toString();
        assertTrue(hold(id, stay(1, 2, 4)));
        assertEquals(1, free(1, 2));
        assertEquals(1, free(0, 4), "one full night is enough to stop a longer stay");
        assertEquals(5, free(0, 1), "the night before");
        assertEquals(5, free(3, 1), "the night of the check-out");
        assertTrue(hold(id, stay(1, 2, 4)), "the same request again is the same hold");
        assertFalse(hold(id, stay(1, 3, 4)), "one booking can't change its stay this way");
        assertFalse(hold(UUID.randomUUID().toString(), stay(2, 1, 2)));
        assertEquals(1, free(1, 2));

        release(id);
        release(id);
        assertEquals(5, free(1, 2));
        assertFalse(hold(id, stay(1, 2, 4)), "a cancelled booking can't take its room back");
        assertEquals(5, free(1, 2));
    }

    @Test void aBookingCancelledBeforeItsHoldArrivedNeverTakesARoom() throws Exception {
        String id = UUID.randomUUID().toString();
        release(id);
        assertFalse(hold(id, stay(0, 1, 1)));
        assertEquals(5, free(0, 1));
    }

    /** Looking whether a room is free and taking it is one step: a second customer waits until the first is done. */
    @Test void aCustomerWaitsWhileAnotherOneIsTakingARoomOfTheSameProvider() throws Exception {
        try (var pool = java.util.concurrent.Executors.newSingleThreadExecutor();
                var another = databases.get("jpDataSource").getConnection()) {
            another.setAutoCommit(false);
            another.createStatement().executeQuery("SELECT 1 FROM property_provider WHERE provider_id='owner' FOR UPDATE").next();
            String wanted = stay(20, 1, 1);
            var customer = pool.submit(() -> hold(UUID.randomUUID().toString(), wanted));
            assertThrows(java.util.concurrent.TimeoutException.class,
                    () -> customer.get(1, java.util.concurrent.TimeUnit.SECONDS));
            another.rollback();
            assertTrue(customer.get(20, java.util.concurrent.TimeUnit.SECONDS));
        }
    }

    @Test void theLastRoomsGoToAsManyCustomersAsThereAreRooms() throws Exception {
        assertTrue(hold(UUID.randomUUID().toString(), stay(0, 3, 3)));
        try (var pool = java.util.concurrent.Executors.newFixedThreadPool(8)) {
            var start = new java.util.concurrent.CountDownLatch(1);
            var customers = new java.util.ArrayList<java.util.concurrent.Future<Boolean>>();
            for (int i = 0; i < 8; i++) {
                String wanted = stay(i % 3, 1 + i % 2, 1);
                customers.add(pool.submit(() -> {
                    start.await();
                    return hold(UUID.randomUUID().toString(), wanted);
                }));
            }
            start.countDown();
            int[] taken = new int[4];
            for (int i = 0; i < 8; i++)
                if (customers.get(i).get(20, java.util.concurrent.TimeUnit.SECONDS))
                    for (int night = i % 3; night <= i % 3 + i % 2; night++) taken[night]++;
            for (int night = 0; night < 3; night++) {
                assertTrue(taken[night] <= 2, "night " + night + " was given away " + taken[night] + " times");
                assertEquals(2 - taken[night], free(night, 1));
            }
        }
        // All of them want the same night.
        int first = 10;
        try (var pool = java.util.concurrent.Executors.newFixedThreadPool(8)) {
            var customers = new java.util.ArrayList<java.util.concurrent.Future<Boolean>>();
            for (int i = 0; i < 8; i++) customers.add(pool.submit(() -> hold(UUID.randomUUID().toString(), stay(first, 1, 1))));
            int won = 0;
            for (var customer : customers) if (customer.get(20, java.util.concurrent.TimeUnit.SECONDS)) won++;
            assertEquals(5, won);
        }
        assertEquals(0, free(first, 1));
    }

    @Test void aQuoteHasThePriceInDollarsAndTheRunningPackage() throws Exception {
        Answer plain = inventory("property-test-booking-key", "quote", stay(0, 2, 1));
        assertEquals("80.00", plain.body().path("nightlyPrice").decimalValue().setScale(2).toString());
        assertEquals("Namba", plain.text("branchName"));
        assertEquals("Sakura", plain.text("providerName"));
        assertEquals("JP", plain.text("country"));
        assertEquals(2, plain.body().path("maxGuests").asInt());
        assertTrue(plain.body().path("discountId").isMissingNode());

        String policy = discount("Quote", "");
        assertEquals(204, send("owner", "PUT", "/policies/" + policy + "/rooms", "{\"roomIds\":[\"" + room + "\"]}").status());
        Answer discounted = inventory("property-test-booking-key", "quote", stay(0, 2, 1));
        assertEquals(policy, discounted.text("discountId"));
        assertEquals(10, discounted.body().path("discountPercentage").asInt());

        String notYet = discount("Later", ",\"startsOn\":\"" + LocalDate.now().plusDays(3) + "\"");
        assertEquals(204, send("owner", "PUT", "/policies/" + notYet + "/rooms", "{\"roomIds\":[\"" + room + "\"]}").status());
        assertTrue(inventory("property-test-booking-key", "quote", stay(0, 2, 1)).body().path("discountId").isMissingNode());
    }

    @Test void onlyBookingMayTakeRooms() throws Exception {
        String allocation = "{\"allocationId\":\"a\",\"country\":\"JP\",\"stay\":" + stay(0, 1, 5) + "}";
        for (String key : new String[] {"", "wrong"})
            for (String[] call : new String[][] {{"quote", stay(0, 1, 1)}, {"hold", allocation}, {"release", allocation}})
                assertEquals(403, inventory(key, call[0], call[1]).status(), call[0]);
        assertEquals(5, free(0, 1));
    }

    @Test void aStayOutsideTheRulesOrARoomThatIsGoneGetsNoPrice() throws Exception {
        for (String bad : new String[] {stay(0, 0, 1), stay(0, 31, 1), stay(2, -1, 1), stay(0, 1, 0), "{}"}) {
            assertEquals(400, inventory("property-test-booking-key", "quote", bad).status(), bad);
            assertEquals(400, inventory("property-test-booking-key", "hold", "{\"allocationId\":\"a\",\"country\":\"JP\",\"stay\":" + bad + "}").status(), bad);
        }
        assertEquals(404, inventory("property-test-booking-key", "quote", stay(0, 1, 1).replace("\"owner\"", "\"other\"")).status());
        String wanted = stay(0, 1, 1);
        assertEquals(204, send("owner", "DELETE", "/rooms/" + room, null).status());
        assertEquals(404, inventory("property-test-booking-key", "quote", wanted).status());
        assertFalse(hold(UUID.randomUUID().toString(), wanted));
    }

    // ---- The addresses the web app uses: a branch is found without naming its country

    private static final String PORTAL_ROOM = """
            {"name":"Suite","description":"High floor","type":"DOUBLE_BED","count":3,"maxGuests":2,"nightlyPrice":15000,
            "amenities":["FREE_WIFI"],"onPartnerSites":true}""";

    private Answer portal(String token, String method, String path, String body) throws Exception {
        return send(token, method, "/api" + path, "application/json", body == null ? null : body.getBytes(StandardCharsets.UTF_8));
    }

    private Answer addPhotos(String token, String path, int count) throws Exception {
        var multipart = new ByteArrayOutputStream();
        for (int i = 0; i < count; i++) {
            multipart.write("--b\r\nContent-Disposition: form-data; name=\"photos\"; filename=\"a.png\"\r\nContent-Type: image/png\r\n\r\n".getBytes(StandardCharsets.UTF_8));
            multipart.write(picture());
            multipart.write("\r\n".getBytes(StandardCharsets.UTF_8));
        }
        multipart.write("--b--\r\n".getBytes(StandardCharsets.UTF_8));
        return send(token, "POST", "/api" + path, "multipart/form-data; boundary=b", multipart.toByteArray());
    }

    @Test void branchesOfBothCountriesAreOneListWithTheirRoomNumbers() throws Exception {
        Answer seoul = portal("owner", "POST", "/branches", "{\"name\":\"Gangnam\",\"countryCode\":\"KR\",\"cityId\":\"KR-SEL\",\"address\":\"152 Teheran-ro\"}");
        assertEquals(201, seoul.status());
        assertEquals("KRW", seoul.text("currency"));
        assertEquals("Seoul", seoul.body().at("/city/name").asString());
        assertEquals(201, portal("owner", "POST", "/branches/" + branch + "/rooms", PORTAL_ROOM).status());
        assertEquals(200, addPhotos("owner", "/branches/" + branch + "/rooms/" + room + "/photos", 1).status());

        var listed = new java.util.HashMap<String, JsonNode>();
        portal("owner", "GET", "/branches", null).body().forEach(b -> listed.put(b.path("id").asString(), b));
        assertTrue(listed.containsKey(seoul.text("id")));
        JsonNode namba = listed.get(branch);
        assertEquals(2, namba.path("roomTypes").asInt());
        assertEquals(1, namba.path("sharedRoomTypes").asInt());
        assertEquals(8, namba.path("roomCount").asInt());
        assertTrue(namba.path("coverPhotoUrl").asString().contains("/api/catalogue-media/JP/"));
        assertEquals(namba, portal("owner", "GET", "/branches/" + branch, null).body());
    }

    @Test void aBranchIsChangedButStaysInItsCountry() throws Exception {
        String moved = "{\"name\":\"New name\",\"countryCode\":\"%s\",\"cityId\":\"%s\",\"address\":\"2 Street\"}";
        assertEquals(400, portal("owner", "PUT", "/branches/" + branch, moved.formatted("KR", "KR-SEL")).status());
        assertEquals(400, portal("owner", "PUT", "/branches/" + branch, moved.formatted("JP", "KR-SEL")).status());
        assertEquals("Namba", portal("owner", "GET", "/branches/" + branch, null).text("name"));
        Answer changed = portal("owner", "PUT", "/branches/" + branch, moved.formatted("JP", "JP-KYO"));
        assertEquals(200, changed.status());
        assertEquals("New name", changed.text("name"));
        assertEquals("JP-KYO", changed.body().at("/city/id").asString());
        for (String bad : new String[] {moved.formatted("XX", "JP-KYO"), "{\"countryCode\":\"JP\",\"cityId\":\"JP-KYO\",\"address\":\"x\"}",
                "{\"name\":\"A\",\"countryCode\":\"JP\",\"cityId\":\"JP-KYO\"}", "{\"name\":\"A\",\"cityId\":\"JP-KYO\",\"address\":\"x\"}"})
            assertEquals(400, portal("owner", "POST", "/branches", bad).status(), bad);
    }

    @Test void aRoomIsAddedReadAndChanged() throws Exception {
        String rooms = "/branches/" + branch + "/rooms";
        Answer added = portal("owner", "POST", rooms, PORTAL_ROOM);
        assertEquals(201, added.status());
        String path = rooms + "/" + added.text("id");
        assertEquals("High floor", added.text("description"));
        assertEquals("Namba", added.text("branchName"));
        assertEquals("JPY", added.text("currency"));
        assertTrue(added.body().path("onPartnerSites").asBoolean());

        String policy = discount("Portal", "");
        String changed = PORTAL_ROOM.replace("15000", "18000").replace("[\"FREE_WIFI\"]", "[]").replace("\"amenities\"", "\"discountPackageId\":\"" + policy + "\",\"amenities\"");
        assertEquals(200, portal("owner", "PUT", path, changed).status());
        JsonNode saved = portal("owner", "GET", path, null).body();
        assertEquals(18000, saved.path("nightlyPrice").asInt());
        assertEquals(0, saved.path("amenities").size());
        assertEquals(policy, saved.path("discountPackageId").asString());
        JsonNode listed = portal("owner", "GET", rooms, null).body().path("items");
        assertEquals(2, listed.size());
        for (JsonNode item : listed)
            if (item.path("id").equals(saved.path("id"))) assertTrue(item.path("discountPackageName").asString().startsWith("Portal"));

        for (String bad : new String[] {changed.replace("18000", "-1"), changed.replace("\"count\":3", "\"count\":null"), changed.replace("DOUBLE_BED", "SOFA"),
                changed.replace("\"amenities\"", "\"photos\":[null],\"amenities\""), changed.replace("\"amenities\"", "\"photos\":[{\"id\":\"\"}],\"amenities\"")})
            assertEquals(400, portal("owner", "PUT", path, bad).status(), bad);
        assertEquals(saved, portal("owner", "GET", path, null).body());
    }

    @Test void aRoomIsOnlyFoundInItsOwnBranch() throws Exception {
        String otherBranch = create("/branches", "{\"name\":\"Umeda\",\"address\":\"1 Street\",\"cityCode\":\"JP-OSA\"}", "branchId");
        String wrong = "/branches/" + otherBranch + "/rooms/" + room;
        assertEquals(404, portal("owner", "GET", wrong, null).status());
        assertEquals(404, portal("owner", "PUT", wrong, PORTAL_ROOM).status());
        assertEquals(404, portal("owner", "POST", wrong + "/archive", null).status());
        assertEquals(404, addPhotos("owner", wrong + "/photos", 1).status());
        assertEquals(404, portal("owner", "PUT", wrong + "/photos", "{\"photos\":[]}").status());
        assertEquals("Double", portal("owner", "GET", "/branches/" + branch + "/rooms/" + room, null).text("name"));
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {"GET|/branches/B|", "PUT|/branches/B|{\"name\":\"Mine\",\"countryCode\":\"JP\",\"cityId\":\"JP-KYO\",\"address\":\"x\"}",
            "GET|/branches/B/rooms|", "POST|/branches/B/rooms|ROOM", "GET|/branches/B/rooms/R|", "PUT|/branches/B/rooms/R|ROOM",
            "POST|/branches/B/rooms/R/archive|", "PUT|/branches/B/rooms/R/photos|{\"photos\":[]}"})
    void anotherProviderCannotUseTheWebAppsAddressesEither(String method, String path, String body) throws Exception {
        assertEquals(200, addPhotos("owner", "/branches/" + branch + "/rooms/" + room + "/photos", 1).status());
        send("other", "POST", "/branches", "{\"name\":\"Other\",\"address\":\"x\",\"cityCode\":\"JP-TYO\"}");
        JsonNode before = portal("owner", "GET", "/branches/" + branch + "/rooms", null).body();
        String target = path.replace("/B", "/" + branch).replace("/R", "/" + room);
        assertEquals(404, portal("other", method, target, "ROOM".equals(body) ? PORTAL_ROOM : body).status());
        assertEquals(401, portal(null, method, target, "ROOM".equals(body) ? PORTAL_ROOM : body).status());
        assertEquals(before, portal("owner", "GET", "/branches/" + branch + "/rooms", null).body());
        assertEquals("Namba", portal("owner", "GET", "/branches/" + branch, null).text("name"));
    }

    @Test void photosAreAddedTogetherReorderedAndRemoved() throws Exception {
        String path = "/branches/" + branch + "/rooms/" + room;
        JsonNode added = addPhotos("owner", path + "/photos", 3).body();
        assertEquals(3, added.size());
        String first = added.path(0).path("id").asString();
        String third = added.path(2).path("id").asString();
        // The second one is left out, so it is removed.
        JsonNode kept = portal("owner", "PUT", path + "/photos", "{\"photos\":[{\"id\":\"" + third + "\",\"description\":\"View\"},{\"id\":\"" + first + "\"}]}").body();
        assertEquals(java.util.List.of(third, first), java.util.List.of(kept.path(0).path("id").asString(), kept.path(1).path("id").asString()));
        JsonNode shown = portal("owner", "GET", path, null).body();
        assertEquals(2, shown.path("photos").size());
        assertEquals("View", shown.at("/photos/0/description").asString());
        assertEquals(shown.at("/photos/0/url"), shown.path("coverPhotoUrl"));

        // A photo of nobody stops the whole change, also the removal of the others.
        assertTrue(portal("owner", "PUT", path + "/photos", "{\"photos\":[{\"id\":\"unknown\"}]}").status() >= 400);
        assertEquals(400, portal("owner", "PUT", path + "/photos", "{}").status());
        assertEquals(400, portal("owner", "PUT", path + "/photos", "{\"photos\":[null]}").status());
        assertEquals(shown, portal("owner", "GET", path, null).body());

        assertEquals(200, portal("owner", "PUT", path + "/photos", "{\"photos\":[]}").status());
        assertEquals(0, portal("owner", "GET", path, null).body().path("photos").size());
    }

    @Test void archivedRoomsAreListedPageByPageNewestFirst() throws Exception {
        String provider = "archiver-" + UUID.randomUUID();
        KNOWN_PROVIDERS.add(provider);
        String own = send(provider, "POST", "/branches", "{\"name\":\"Old\",\"address\":\"x\",\"cityCode\":\"JP-TYO\"}").text("branchId");
        var ids = new java.util.ArrayList<String>();
        for (int i = 0; i < 23; i++) ids.add(portal(provider, "POST", "/branches/" + own + "/rooms", PORTAL_ROOM.replace("Suite", "Room " + i)).text("id"));
        JsonNode active = portal(provider, "GET", "/branches/" + own + "/rooms", null).body();
        assertEquals(20, active.path("items").size());
        assertEquals(3, portal(provider, "GET", "/branches/" + own + "/rooms?cursor=" + active.path("nextCursor").asString(), null).body().path("items").size());
        assertEquals(400, portal(provider, "GET", "/branches/" + own + "/rooms?cursor=unknown", null).status());

        PENDING_ROOMS.add(ids.getFirst());
        try {
            assertEquals(409, portal(provider, "POST", "/branches/" + own + "/rooms/" + ids.getFirst() + "/archive", null).status());
        } finally {
            PENDING_ROOMS.remove(ids.getFirst());
        }
        for (String id : ids) assertEquals(204, portal(provider, "POST", "/branches/" + own + "/rooms/" + id + "/archive", null).status());
        JsonNode firstPage = portal(provider, "GET", "/rooms/archived", null).body();
        assertEquals(20, firstPage.path("items").size());
        assertEquals("Room 22", firstPage.at("/items/0/name").asString());
        assertEquals("Old", firstPage.at("/items/0/branchName").asString());
        JsonNode lastPage = portal(provider, "GET", "/rooms/archived?cursor=" + firstPage.path("nextCursor").asString(), null).body();
        assertEquals(java.util.List.of("Room 2", "Room 1", "Room 0"), java.util.stream.StreamSupport.stream(lastPage.path("items").spliterator(), false).map(r -> r.path("name").asString()).toList());
        assertFalse(lastPage.path("nextCursor").isString());
        assertEquals(400, portal(provider, "GET", "/rooms/archived?cursor=unknown", null).status());
        assertEquals(0, portal(provider, "GET", "/branches/" + own + "/rooms", null).body().path("items").size());
    }

    // ---- The discount of a booking draft

    private Answer policyLookup(String token, String path, String body) throws Exception {
        return send(token, "POST", "/internal/room-policy" + path, "application/json", body.getBytes(StandardCharsets.UTF_8));
    }

    @Test void thePackageOfARoomIsReadWithTheServicesKeyOnly() throws Exception {
        String policy = discount("Internal", "");
        assertEquals(204, send("owner", "PUT", "/policies/" + policy + "/rooms", "{\"roomIds\":[\"" + room + "\"]}").status());
        Thread.sleep(50); // The database's clock can be a few milliseconds ahead of Java's.
        String now = "{\"country\":\"JP\",\"roomId\":\"" + room + "\",\"at\":\"" + java.time.Instant.now() + "\"}";
        for (String path : new String[] {"", "/history", "/verify"})
            for (String token : new String[] {null, "owner", "wrong"}) assertEquals(401, policyLookup(token, path, now).status());
        Answer found = policyLookup("property-test-token", "", now);
        assertEquals(200, found.status());
        assertEquals(policy, found.text("policyId"));
        assertEquals("Asia/Tokyo", found.text("timeZone"));
        assertEquals("JPY", found.text("currency"));
        Answer history = policyLookup("property-test-token", "/history", now);
        assertEquals(policy, history.text("policyId"));

        String evidence = "{\"country\":\"JP\",\"roomId\":\"" + room + "\",\"providerId\":\"owner\",\"policyId\":\"" + policy + "\",\"revision\":" + history.body().path("revision").asLong()
                + ",\"percentage\":10,\"timeZone\":\"Asia/Tokyo\",\"membershipTier\":\"PREMIUM\",\"membershipValidUntil\":\"2099-01-01T00:00:00Z\",\"sentAt\":\"" + java.time.Instant.now()
                + "\",\"subtotalMinor\":1000,\"discountMinor\":100,\"totalMinor\":%d}";
        assertTrue(policyLookup("property-test-token", "/verify", evidence.formatted(900)).body().asBoolean());
        assertFalse(policyLookup("property-test-token", "/verify", evidence.formatted(800)).body().asBoolean());

        assertEquals(404, policyLookup("property-test-token", "", now.replace(room, "unknown")).status());
        String tomorrow = "{\"country\":\"JP\",\"roomId\":\"" + room + "\",\"at\":\"2099-01-01T00:00:00Z\"}";
        for (String path : new String[] {"", "/history"}) assertEquals(400, policyLookup("property-test-token", path, tomorrow).status());
    }
}
