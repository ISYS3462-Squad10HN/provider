package squad10.group20.booking.config;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;

/** What a booking draft asks the Customer Portal and Property. An answer that can't be trusted counts as an outage. */
class HttpBookingGatewayTest {
    private static HttpServer server;
    private static String url;
    private static volatile int status;
    private static volatile String body;
    private static volatile String askedWith;
    private static volatile String askedFor;

    @BeforeAll static void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
        server.createContext("/",call -> {
            try (call) {
                askedWith = call.getRequestHeaders().getFirst("Authorization");
                askedFor = call.getRequestURI().toString();
                call.getRequestBody().readAllBytes();
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                call.getResponseHeaders().add("Content-Type","application/json");
                call.sendResponseHeaders(status,bytes.length);
                call.getResponseBody().write(bytes);
            }
        });
        server.start();
        url = "http://127.0.0.1:"+server.getAddress().getPort();
    }

    @AfterAll static void stop() { server.stop(0); }

    private static HttpBookingGateway gateway() { return new HttpBookingGateway(url+"/membership",url+"/room-policy","secret"); }

    private static void answers(int code, String json) {
        status = code;
        body = json;
        askedWith = askedFor = null;
    }

    private static int refusal(Runnable call) {
        return assertThrows(ResponseStatusException.class,call::run).getStatusCode().value();
    }

    @Test void theMembershipIsReadWithTheCustomersOwnToken() {
        answers(200,"{\"customerId\":\"c\",\"orderId\":\"a b\",\"membershipTier\":\"PREMIUM\",\"membershipValidUntil\":\"2027-05-01T00:00:00Z\"}");
        var membership = gateway().membership("Bearer token","a b");
        assertEquals("PREMIUM",membership.membershipTier());
        assertEquals(Instant.parse("2027-05-01T00:00:00Z"),membership.membershipValidUntil());
        assertEquals("Bearer token",askedWith);
        assertEquals("/membership?orderId=a%20b",askedFor);
    }

    @ParameterizedTest
    @ValueSource(strings={"{\"orderId\":\"o\",\"membershipTier\":\"PREMIUM\"}","{\"customerId\":\" \",\"orderId\":\"o\",\"membershipTier\":\"PREMIUM\"}",
            "{\"customerId\":\"c\",\"orderId\":\"somebody-elses\",\"membershipTier\":\"PREMIUM\"}","{\"customerId\":\"c\",\"orderId\":\"o\",\"membershipTier\":\"GOLD\"}","null"})
    void aMembershipThatMakesNoSenseIsNotUsed(String answer) {
        answers(200,answer);
        assertEquals(503,refusal(() -> gateway().membership("Bearer token","o")));
    }

    @Test void aRefusedCustomerIsNotAnOutage() {
        answers(200,"{}");
        for (String token : new String[] {null,"token","Bearer "}) assertEquals(401,refusal(() -> gateway().membership(token,"o")));
        assertNull(askedFor,"nobody was asked");
        answers(403,"{}");
        assertEquals(401,refusal(() -> gateway().membership("Bearer token","o")));
        answers(500,"{}");
        assertEquals(503,refusal(() -> gateway().membership("Bearer token","o")));
        assertEquals(503,refusal(() -> new HttpBookingGateway("http://127.0.0.1:1","","").membership("Bearer token","o")));
    }

    @Test void theRoomIsReadWithTheServicesOwnKey() {
        answers(200,"{\"roomId\":\"r\",\"providerId\":\"p\",\"timeZone\":\"Asia/Tokyo\",\"nightlyPrice\":12000,\"currency\":\"JPY\",\"active\":true}");
        assertEquals("JPY",gateway().policy("JP","r",Instant.now()).currency());
        assertEquals("Bearer secret",askedWith);
        answers(404,"{}");
        assertEquals(404,refusal(() -> gateway().policy("JP","r",Instant.now())));
        answers(200,"{\"roomId\":\"another\",\"providerId\":\"p\",\"timeZone\":\"Asia/Tokyo\",\"nightlyPrice\":12000,\"currency\":\"JPY\",\"active\":true}");
        assertEquals(503,refusal(() -> gateway().policy("JP","r",Instant.now())));
        answers(200,"{\"roomId\":\"r\",\"active\":true}");
        assertEquals(503,refusal(() -> gateway().policy("JP","r",Instant.now())));
        answers(500,"{}");
        assertEquals(503,refusal(() -> gateway().policy("JP","r",Instant.now())));
    }

    @Test void withoutAddressesDraftsAreUnavailable() {
        var unset = new HttpBookingGateway("","","");
        assertEquals(503,refusal(() -> unset.membership("Bearer token","o")));
        assertEquals(503,refusal(() -> unset.policy("JP","r",Instant.now())));
    }
}
