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
                    default -> "{}";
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
}
