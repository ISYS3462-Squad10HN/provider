package squad10.group20.booking;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.NONE)
@EnabledIfEnvironmentVariable(named="PROPERTY_TEST_JDBC_URL", matches=".+")
class WorkflowPostgresTest {
    static final String SCHEMA = "workflow_"+UUID.randomUUID().toString().replace("-","");
    static JdbcTemplate admin;
    static HttpServer account;
    @Autowired WorkflowController workflow;
    @Autowired RoomArchiveGuard guard;
    @Autowired JdbcTemplate db;
    @Autowired Reservations reservations;
    @Autowired tools.jackson.databind.ObjectMapper json;

    @DynamicPropertySource static void settings(DynamicPropertyRegistry p) throws Exception {
        String url = System.getenv("PROPERTY_TEST_JDBC_URL");
        var user = System.getenv("PROPERTY_TEST_DB_USER");
        var password = System.getenv("PROPERTY_TEST_DB_PASSWORD");
        admin = new JdbcTemplate(new DriverManagerDataSource(url,user,password));
        admin.execute("CREATE SCHEMA "+SCHEMA);
        account = HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        account.createContext("/api/providers/me", exchange -> {
            String id = "Bearer other".equals(exchange.getRequestHeaders().getFirst("Authorization")) ? "other" : "owner";
            byte[] body = ("{\"role\":\"PROVIDER_RECEPTIONIST\",\"id\":\""+id+"\"}").getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type","application/json");
            exchange.sendResponseHeaders(200,body.length);
            try (var out = exchange.getResponseBody()) { out.write(body); }
        });
        account.start();
        p.add("BOOKING_JDBC_URL",()->url+"?currentSchema="+SCHEMA);
        p.add("BOOKING_DB_USER",()->user);
        p.add("BOOKING_DB_PASSWORD",()->password);
        p.add("BOOKING_ACCOUNT_URL",()->"http://127.0.0.1:"+account.getAddress().getPort());
        p.add("BOOKING_INTERNAL_KEY",()->"integration-test-key");
    }

    @AfterAll static void cleanup() {
        if (account!=null) account.stop(0);
        if (admin!=null) admin.execute("DROP SCHEMA "+SCHEMA+" CASCADE");
    }

    @Test void malformedStayDatesAreRejectedAsInvalidRequests() {
        var request = json.createObjectNode()
                .put("originSquadId", "SQUAD-10").put("orderId", "invalid-dates")
                .put("checkInDate", "2030-01-01").put("checkOutDate", "2030-02-30");
        var error = assertThrows(ResponseStatusException.class, () -> reservations.quote(request));
        assertEquals(400, error.getStatusCode().value());
    }

    @Test void listArchiveAndProtectRooms() {
        db.update("""
                INSERT INTO booking_workflow(booking_id,provider_id,branch_id,room_id,status,created_at,snapshot)
                VALUES ('older','owner','b','r','PENDING',now()-interval '1 day','{"guestName":"A"}'),
                       ('newer','owner','b','r','PENDING',now(),'{"guestName":"B"}')
                """);
        assertEquals("newer",workflow.list("Bearer demo","PENDING","","b",null,null,null,null,"requested-desc").items().getFirst().get("id").asString());
        assertEquals(0,workflow.list("Bearer other","PENDING","",null,null,null,null,null,"requested-desc").items().size());
        var scope = new RoomArchiveGuard.Scope("owner",List.of("r"));
        assertEquals(409,assertThrows(ResponseStatusException.class,()->guard.close("integration-test-key",scope)).getStatusCode().value());
        assertFalse(db.queryForObject("SELECT closed FROM booking_room WHERE room_id='r'",Boolean.class));
        assertEquals(409,assertThrows(ResponseStatusException.class,()->workflow.archive("Bearer demo","older")).getStatusCode().value());
        db.update("UPDATE booking_workflow SET status='CANCELLED' WHERE provider_id='owner' AND branch_id='b'");
        workflow.archive("Bearer demo","older");
        assertEquals(1L,workflow.counts("Bearer demo","b",null).get("ARCHIVED"));
        assertEquals("CANCELLED",workflow.detail("Bearer demo","older").get("status").asString());
        guard.close("integration-test-key",scope);
        guard.close("integration-test-key",scope);
        assertThrows(org.springframework.dao.DataAccessException.class,()->db.update("""
                INSERT INTO booking_workflow VALUES ('late','owner','r','b','PENDING',false,now(),'{}')
                """));
    }
    @Test void filtersAndPaginatesCheckInDatesForTheSignedInProvider() {
        db.update("""
                INSERT INTO booking_workflow(booking_id,provider_id,branch_id,room_id,status,created_at,snapshot)
                SELECT 'bkg-sorted-' || lpad(seq::text,2,'0'),'owner','sorting','sorting-room','CONFIRMED',now(),
                    jsonb_build_object('countryCode','JP','checkIn',
                        CASE WHEN seq < 23 THEN '2030-01-02' ELSE '2030-01-03' END)
                FROM generate_series(1,23) seq
                """);
        db.update("""
                INSERT INTO booking_workflow(booking_id,provider_id,branch_id,room_id,status,created_at,snapshot)
                VALUES ('bkg-other-country','owner','sorting','sorting-room','CONFIRMED',now(),
                    '{"countryCode":"KR","checkIn":"2030-01-02"}'),
                    ('bkg-other-provider','other','sorting','sorting-room','CONFIRMED',now(),
                    '{"countryCode":"JP","checkIn":"2030-01-02"}'),
                    ('bkg-historical','owner','historical','historical-room','CANCELLED',now(),
                    '{"refundAmount":42,"refundUpdatedAt":"2030-01-01T01:00:00Z","refundFailureReason":"card_expired"}')
                """);
        db.update("""
                INSERT INTO reservation_order(origin,order_id,booking_id,quote)
                VALUES ('SQUAD-10','historical','bkg-historical','{"offer":{"country":"KR"}}')
                """);

        var date = LocalDate.of(2030, 1, 2);
        var first = workflow.list("Bearer demo","CONFIRMED","bkg-sorted","sorting",null,"JP",date,date,"check-in-asc");
        assertEquals(20, first.items().size());
        assertEquals("bkg-sorted-01", first.items().getFirst().get("id").asString());
        assertEquals("bkg-sorted-20", first.nextCursor());
        var second = workflow.list("Bearer demo","CONFIRMED","bkg-sorted","sorting",first.nextCursor(),"JP",date,date,"check-in-asc");
        assertEquals(List.of("bkg-sorted-21", "bkg-sorted-22"),
                second.items().stream().map(b -> b.get("id").asString()).toList());
        assertNull(second.nextCursor());

        var descending = workflow.list("Bearer demo","CONFIRMED","","sorting",null,"JP",date,null,"check-in-desc");
        assertEquals("bkg-sorted-23", descending.items().getFirst().get("id").asString());
        assertEquals(1L, workflow.counts("Bearer demo","sorting","KR").get("CONFIRMED"));
        var historical = workflow.list("Bearer demo","CANCELLED","","historical",null,"KR",null,null,"requested-desc");
        assertEquals("KR", historical.items().getFirst().get("countryCode").asString());
        var detail = workflow.detail("Bearer demo","bkg-historical");
        assertEquals(42, detail.get("refundAmount").asInt());
        assertEquals("card_expired", detail.get("refundFailureReason").asString());
        assertEquals("2030-01-01T01:00:00Z", detail.get("refundUpdatedAt").asString());
        assertEquals(404, assertThrows(ResponseStatusException.class,
                () -> workflow.detail("Bearer other","bkg-historical")).getStatusCode().value());
    }
}
