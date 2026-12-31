package squad10.group20.booking;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/** The whole booking service over HTTP and PostgreSQL. Account and Property are stand-ins, Kafka is a mock. */
@EnabledIfEnvironmentVariable(named="PROPERTY_TEST_JDBC_URL", matches=".+")
@SpringBootTest(webEnvironment=WebEnvironment.RANDOM_PORT)
abstract class BookingAppTest {
    static final String KEY = "booking-app-test-key";
    static final String OWNER = "owner";
    static final String CUSTOMER = "customer-1";
    static final LocalDate CHECK_IN = LocalDate.now().plusDays(20);
    static final Property PROPERTY = new Property();
    private static final String SCHEMA = "app_"+UUID.randomUUID().toString().replace("-","");
    private static final HttpClient HTTP = HttpClient.newHttpClient();

    @Autowired Reservations reservations;
    @Autowired JdbcTemplate db;
    @Autowired ObjectMapper json;
    @MockitoBean KafkaTemplate<String,String> kafka;
    @Value("${local.server.port}") int port;
    String order;

    record Answer(int status, JsonNode body) {}

    /** Property's side of the agreement: it quotes, and gives a room away only once. */
    static class Property {
        final HttpServer server;
        final Map<String,Integer> free = new ConcurrentHashMap<>();
        final Map<String,String> held = new ConcurrentHashMap<>();
        final List<String> released = new CopyOnWriteArrayList<>();
        volatile Map<String,Object> offer;
        volatile boolean down;
        volatile int holds;

        Property() {
            try {
                server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
            } catch (IOException exception) {
                throw new IllegalStateException(exception);
            }
            server.setExecutor(Executors.newCachedThreadPool(task -> {
                var thread = new Thread(task);
                thread.setDaemon(true);
                return thread;
            }));
            var json = new ObjectMapper();
            server.createContext("/api/providers/me",call -> {
                String token = call.getRequestHeaders().getFirst("Authorization").substring(7);
                if (token.startsWith("status-")) answer(call,Integer.parseInt(token.substring(7)),"{}");
                else answer(call,200,json.writeValueAsString(Map.of("id",token,"role",
                        token.equals("customer") ? "CUSTOMER" : "PROVIDER_RECEPTIONIST","email","not@needed.example")));
            });
            server.createContext("/internal/booking-inventory/",call -> {
                var body = json.readTree(call.getRequestBody().readAllBytes());
                if (down) answer(call,503,"{}");
                else if (!KEY.equals(call.getRequestHeaders().getFirst("X-Internal-Key"))) answer(call,403,"{}");
                else switch (call.getRequestURI().getPath().replaceAll(".*/","")) {
                    case "quote" -> {
                        if (offer==null) answer(call,404,"{}");
                        else answer(call,200,json.writeValueAsString(offer));
                    }
                    case "hold" -> answer(call,200,String.valueOf(hold(body)));
                    default -> {
                        released.add(body.path("allocationId").asString());
                        answer(call,204,null);
                    }
                }
            });
            server.start();
        }

        private synchronized boolean hold(JsonNode body) {
            holds++;
            String id = body.path("allocationId").asString();
            String room = body.at("/stay/roomId").asString();
            if (held.containsKey(id)) return true;
            int quantity = body.at("/stay/quantity").asInt();
            if (free.getOrDefault(room,0) < quantity) return false;
            free.merge(room,-quantity,Integer::sum);
            held.put(id,room);
            return true;
        }

        private static void answer(HttpExchange call, int status, String body) throws IOException {
            try (call) {
                byte[] bytes = body==null ? new byte[0] : body.getBytes(StandardCharsets.UTF_8);
                call.getResponseHeaders().add("Content-Type","application/json");
                call.sendResponseHeaders(status,bytes.length==0 ? -1 : bytes.length);
                if (bytes.length>0) call.getResponseBody().write(bytes);
            }
        }

        String url() { return "http://127.0.0.1:"+server.getAddress().getPort(); }
    }

    private static JdbcTemplate admin() {
        return new JdbcTemplate(new DriverManagerDataSource(System.getenv("PROPERTY_TEST_JDBC_URL"),
                System.getenv("PROPERTY_TEST_DB_USER"),System.getenv("PROPERTY_TEST_DB_PASSWORD")));
    }

    @DynamicPropertySource static void settings(DynamicPropertyRegistry p) {
        String url = System.getenv("PROPERTY_TEST_JDBC_URL");
        // The test classes share one application, so the schema goes when the tests end.
        if (Boolean.FALSE.equals(admin().queryForObject("SELECT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname=?)",Boolean.class,SCHEMA))) {
            admin().execute("CREATE SCHEMA "+SCHEMA);
            Runtime.getRuntime().addShutdownHook(new Thread(() -> admin().execute("DROP SCHEMA IF EXISTS "+SCHEMA+" CASCADE")));
        }
        p.add("BOOKING_JDBC_URL",()->url+(url.contains("?") ? "&" : "?")+"currentSchema="+SCHEMA);
        p.add("BOOKING_DB_USER",()->System.getenv("PROPERTY_TEST_DB_USER"));
        p.add("BOOKING_DB_PASSWORD",()->System.getenv("PROPERTY_TEST_DB_PASSWORD"));
        p.add("BOOKING_ACCOUNT_URL",PROPERTY::url);
        p.add("BOOKING_PROPERTY_URL",PROPERTY::url);
        p.add("BOOKING_INTERNAL_KEY",()->KEY);
    }

    @BeforeEach void aRoomWithFiveFree() {
        order = "order-"+UUID.randomUUID();
        PROPERTY.down = false;
        PROPERTY.holds = 0;
        PROPERTY.free.put(room(),5);
        PROPERTY.offer = offer("100.00",null);
    }

    String room() { return "room-"+order; }

    static Map<String,Object> offer(String price, Integer discount) {
        var offer = new java.util.HashMap<String,Object>(Map.of("country","JP","branchId","branch-1","branchName","Osaka Namba",
                "roomName","Deluxe twin","providerName","Sakura Stay","photo","https://portal.example/photo.jpg",
                "maxGuests",2,"available",5,"nightlyPrice",new java.math.BigDecimal(price)));
        if (discount!=null) offer.putAll(Map.of("discountId","package-1","discountName","Winter","discountPercentage",discount,"discountRevision",1));
        return offer;
    }

    /** Three nights in one room for two guests. */
    ObjectNode stay() {
        return json.createObjectNode().put("originSquadId","SQUAD-10").put("orderId",order).put("providerId",OWNER)
                .put("roomId",room()).put("checkInDate",CHECK_IN.toString()).put("checkOutDate",CHECK_IN.plusDays(3).toString())
                .put("roomQuantity",1).put("adults",2).put("children",0).put("membershipTier","STANDARD");
    }

    ObjectNode premium(Instant until) {
        return stay().put("membershipTier","PREMIUM").put("membershipValidUntil",until.toString());
    }

    /** The order as the Customer Portal sends it once the money is captured. */
    ObjectNode paid(ObjectNode stay, Map<String,Object> quote) {
        var paid = stay.deepCopy().put("quoteId",(String) quote.get("quoteId")).put("customerId",CUSTOMER)
                .put("customerFullName","Aiko Tanaka");
        paid.set("payment",json.createObjectNode().put("paymentId","pay-"+order).put("status","CAPTURED")
                .put("amountMinor",(Long) quote.get("amountMinor")).put("currency","USD")
                .put("providerReference","pi_"+order).put("capturedAt",Instant.now().toString()));
        return paid;
    }

    ObjectNode paidOrder() { return paid(stay(),reservations.quote(stay())); }

    /** A booking that waits for approval. Returns its ID. */
    String booked() { return (String) reservations.create(paidOrder()).get("bookingId"); }

    ObjectNode cancellation(String bookingId) {
        return json.createObjectNode().put("originSquadId","SQUAD-10").put("orderId",order).put("bookingId",bookingId)
                .put("customerId",CUSTOMER).put("cancelledBy","CUSTOMER").put("reason","Travel plans changed");
    }

    JsonNode status() {
        return json.readTree(json.writeValueAsString(reservations.status(
                json.createObjectNode().put("originSquadId","SQUAD-10").put("orderId",order))));
    }

    /** What was decided about the money of this order, oldest first: "RELEASE 30000 USD". */
    List<String> moneyDecisions() {
        return db.queryForList("""
                SELECT a.action||' '||a.amount_minor||' '||a.currency FROM booking_payment_action a
                JOIN booking_outbox e ON e.payload->'paymentDecision'->>'paymentActionId'=a.action_id
                WHERE a.order_id=? ORDER BY e.revision
                """,String.class,order);
    }

    /** What the Customer Portal is told about this order, oldest first. */
    List<JsonNode> outcomes() {
        return new ArrayList<>(db.query("SELECT payload FROM booking_outbox WHERE order_id=? AND kind='BOOKING_OUTCOME' ORDER BY revision",
                (rs,i) -> json.readTree(rs.getString(1)),order));
    }

    int bookings() {
        return db.queryForObject("SELECT count(*) FROM booking_workflow WHERE room_id=?",Integer.class,room());
    }

    Answer send(String token, String method, String path, String body) {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/bookings"+path))
                .method(method,body==null ? BodyPublishers.noBody() : BodyPublishers.ofString(body))
                .header("Content-Type","application/json");
        if (token!=null) request.header("Authorization","Bearer "+token);
        try {
            var response = HTTP.send(request.build(),BodyHandlers.ofString());
            boolean isJson = response.headers().firstValue("Content-Type").orElse("").contains("json");
            return new Answer(response.statusCode(),json.readTree(isJson ? response.body() : "{}"));
        } catch (IOException exception) {
            throw new IllegalStateException(exception);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(interrupted);
        }
    }

    Answer get(String path) { return send(OWNER,"GET",path,null); }
    Answer post(String path) { return send(OWNER,"POST",path,null); }
}
