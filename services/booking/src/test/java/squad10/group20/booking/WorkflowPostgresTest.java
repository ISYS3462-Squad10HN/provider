package squad10.group20.booking;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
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
        assertEquals("newer",workflow.list("Bearer demo","PENDING","","b",null).items().getFirst().get("id").asString());
        assertEquals(0,workflow.list("Bearer other","PENDING","",null,null).items().size());
        var scope = new RoomArchiveGuard.Scope("owner",List.of("r"));
        assertEquals(409,assertThrows(ResponseStatusException.class,()->guard.close("integration-test-key",scope)).getStatusCode().value());
        assertFalse(db.queryForObject("SELECT closed FROM booking_room WHERE room_id='r'",Boolean.class));
        assertEquals(409,assertThrows(ResponseStatusException.class,()->workflow.archive("Bearer demo","older")).getStatusCode().value());
        db.update("UPDATE booking_workflow SET status='CANCELLED' WHERE provider_id='owner'");
        workflow.archive("Bearer demo","older");
        assertEquals(1L,workflow.counts("Bearer demo","b").get("ARCHIVED"));
        assertEquals("CANCELLED",workflow.detail("Bearer demo","older").get("status").asString());
        guard.close("integration-test-key",scope);
        guard.close("integration-test-key",scope);
        assertThrows(org.springframework.dao.DataAccessException.class,()->db.update("""
                INSERT INTO booking_workflow VALUES ('late','owner','r','b','PENDING',false,now(),'{}')
                """));
    }
}
