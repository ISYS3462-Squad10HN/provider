package squad10.group20.booking;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.*;
import org.apache.kafka.clients.consumer.ConsumerRecord;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.NONE)
@EnabledIfEnvironmentVariable(named="PROPERTY_TEST_JDBC_URL", matches=".+")
class WorkflowPostgresTest {
    static final String SCHEMA = "workflow_"+UUID.randomUUID().toString().replace("-","");
    static JdbcTemplate admin;
    static HttpServer account;
    static final java.util.concurrent.atomic.AtomicBoolean premiumPolicyActive = new java.util.concurrent.atomic.AtomicBoolean(true);
    @Autowired WorkflowController workflow;
    @Autowired RoomArchiveGuard guard;
    @Autowired JdbcTemplate db;
    @Autowired Reservations reservations;
    @Autowired ReservationKafka kafka;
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
        account.createContext("/internal/booking-inventory/quote", exchange -> {
            var stay = new tools.jackson.databind.ObjectMapper().readTree(exchange.getRequestBody());
            String discount = "discount-room".equals(stay.path("roomId").stringValue(null)) && premiumPolicyActive.get()
                    ? ",\"discountId\":\"premium-policy\",\"discountName\":\"Premium\",\"discountPercentage\":10,\"discountRevision\":1"
                    : "";
            byte[] body = ("""
                    {"country":"JP","branchId":"joint-branch","branchName":"Tokyo",
                    "roomName":"Double","providerName":"Joint test hotel","maxGuests":2,
                    "available":3,"nightlyPrice":60
                    """ + discount + "}").getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            try (var out = exchange.getResponseBody()) { out.write(body); }
        });
        account.createContext("/internal/booking-inventory/hold", exchange -> {
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, 4);
            try (var out = exchange.getResponseBody()) { out.write("true".getBytes(StandardCharsets.UTF_8)); }
        });
        account.createContext("/internal/booking-inventory/release", exchange -> {
            exchange.sendResponseHeaders(204, -1);
            exchange.close();
        });
        account.start();
        p.add("BOOKING_JDBC_URL",()->url+"?currentSchema="+SCHEMA);
        p.add("BOOKING_DB_USER",()->user);
        p.add("BOOKING_DB_PASSWORD",()->password);
        p.add("BOOKING_ACCOUNT_URL",()->"http://127.0.0.1:"+account.getAddress().getPort());
        p.add("BOOKING_PROPERTY_URL",()->"http://127.0.0.1:"+account.getAddress().getPort());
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

    @Test void restErrorsExposeMessagesAndCancellationFieldErrors() throws Exception {
        var mvc = org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(workflow)
                .setControllerAdvice(new WorkflowErrors()).build();
        mvc.perform(get("/api/bookings"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Unauthorized"));
        mvc.perform(get("/api/bookings/missing").header("Authorization", "Bearer demo"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Booking not found."));
        mvc.perform(post("/api/bookings/missing/cancellation").header("Authorization", "Bearer demo")
                        .contentType("application/json").content("{\"reason\":\"" + "x".repeat(501) + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Validation failed."))
                .andExpect(jsonPath("$.errors[0].field").value("reason"))
                .andExpect(jsonPath("$.errors[0].message").isNotEmpty());
    }

    @Test void paidBookingReplaysAndShowsOnlyTheCurrentSettlementAfterCustomerCancellation() {
        var request = quoteAndCapture("joint-approval");
        assertEquals("UNKNOWN", reservations.status(request).get("result"));
        var created = reservations.create(request);
        assertEquals(created, reservations.create(request));
        assertEquals("PENDING_APPROVAL", created.get("bookingStatus"));
        String bookingId = (String) created.get("bookingId");

        assertEquals("CONFIRMED", workflow.approve("Bearer demo", bookingId).get("status").asString());
        var approved = reservations.status(request);
        var release = (Reservations.Decision) approved.get("paymentDecision");
        assertEquals("RELEASE", release.action());
        workflow.approve("Bearer demo", bookingId);
        assertEquals(approved, reservations.status(request));
        var released = settlement(request, bookingId, release);
        released.putObject("releaseResult").put("status", "SUCCEEDED");
        reservations.settlement(released);
        assertEquals("RELEASED", workflow.detail("Bearer demo", bookingId).get("paymentStatus").asString());

        request.put("bookingId", bookingId).put("cancelledBy", "CUSTOMER");
        assertEquals("ACCEPTED", reservations.cancel(request).get("decision"));
        var cancelled = reservations.status(request);
        assertEquals("ACCEPTED", reservations.cancel(request).get("decision"));
        assertEquals(cancelled, reservations.status(request));
        var refund = (Reservations.Decision) cancelled.get("paymentDecision");
        assertEquals("REFUND", refund.action());
        var refunded = settlement(request, bookingId, refund);
        refunded.putObject("customerRefund").put("status", "SUCCEEDED");
        refunded.putObject("providerRecovery").put("status", "SUCCEEDED");
        reservations.settlement(refunded);
        reservations.settlement(refunded);
        var conflictingReplay = refunded.deepCopy();
        conflictingReplay.putObject("customerRefund").put("status", "FAILED");
        assertEquals(409, assertThrows(ResponseStatusException.class,
                () -> reservations.settlement(conflictingReplay)).getStatusCode().value());
        reservations.settlement(released.put("settlementRevision", 2));
        var view = workflow.detail("Bearer demo", bookingId);
        assertEquals("CANCELLED", view.get("status").asString());
        assertEquals("CUSTOMER", view.get("cancelledBy").asString());
        assertEquals("REFUNDED", view.get("paymentStatus").asString());
        db.update("UPDATE booking_workflow SET snapshot=snapshot - 'refundAmount' WHERE booking_id=?", bookingId);
        assertEquals(refund.amountMinor(), workflow.detail("Bearer demo", bookingId).path("refundAmount").decimalValue()
                .movePointRight(2).longValueExact());
        assertEquals(2, db.queryForObject("""
                SELECT count(*) FROM booking_outbox WHERE order_id='joint-approval' AND kind='BOOKING_OUTCOME'
                """, Integer.class));
    }

    @Test void bookingResponsesOmitBlankAndMissingGuestEmails() {
        String token = "Bearer demo";
        String approvedId = (String) reservations.create(quoteAndCapture("email-approval")).get("bookingId");
        String cancelledId = (String) reservations.create(quoteAndCapture("email-cancellation")).get("bookingId");
        assertFalse(workflow.list(token, "PENDING", approvedId, null, null, null, null, null, "requested-desc").items().getFirst().has("guestEmail"));
        assertFalse(workflow.approve(token, approvedId).has("guestEmail"));

        // Older snapshots can contain whitespace, JSON null, or no email at all.
        for (String email : List.of("{\"guestEmail\":\"  \\t\\n\"}", "{\"guestEmail\":null}", "{}")) {
            db.update("UPDATE booking_workflow SET snapshot=(snapshot - 'guestEmail') || ?::jsonb WHERE booking_id=?",
                    email, cancelledId);
            assertFalse(workflow.detail(token, cancelledId).has("guestEmail"));
        }
        db.update("UPDATE booking_workflow SET snapshot=snapshot || ?::jsonb WHERE booking_id=?",
                "{\"guestEmail\":\"  \\t\"}", cancelledId);
        assertFalse(workflow.cancel(token, cancelledId, null).has("guestEmail"));
        assertFalse(workflow.archive(token, cancelledId).has("guestEmail"));

        db.update("UPDATE booking_workflow SET snapshot=snapshot || ?::jsonb WHERE booking_id=?",
                "{\"guestEmail\":\"guest@example.test\"}", cancelledId);
        assertEquals("guest@example.test", workflow.detail(token, cancelledId).get("guestEmail").asString());
    }

    @Test void receptionistRefusalKeepsOneRefundDecisionOnReplay() {
        var request = quoteAndCapture("joint-refusal");
        String bookingId = (String) reservations.create(request).get("bookingId");
        workflow.cancel("Bearer demo", bookingId, new WorkflowController.Cancellation("Unavailable"));
        var decision = reservations.status(request);
        workflow.cancel("Bearer demo", bookingId, new WorkflowController.Cancellation("Unavailable"));
        assertEquals(decision, reservations.status(request));
        assertEquals("REFUND", ((Reservations.Decision) decision.get("paymentDecision")).action());
        assertEquals("PROVIDER", workflow.detail("Bearer demo", bookingId).get("cancelledBy").asString());
        assertEquals(1, db.queryForObject("""
                SELECT count(*) FROM booking_outbox WHERE order_id='joint-refusal' AND kind='BOOKING_OUTCOME'
                """, Integer.class));
    }

    @Test void appliesOnlyAnEligiblePolicyAndKeepsIssuedQuotesAfterCancellation() {
        var now = java.time.Instant.now();
        var standard = quoteRequest("discount-standard", "discount-room");
        var expired = quoteRequest("discount-expired", "discount-room").put("membershipTier", "PREMIUM")
                .put("membershipValidUntil", now.minusSeconds(60).toString());
        var premium = quoteRequest("discount-premium", "discount-room").put("membershipTier", "PREMIUM")
                .put("membershipValidUntil", now.plusSeconds(3600).toString());
        assertEquals(12000L, reservations.quote(standard).get("amountMinor"));
        assertEquals(12000L, reservations.quote(expired).get("amountMinor"));
        var issued = reservations.quote(premium);
        assertEquals(10800L, issued.get("amountMinor"));
        assertEquals(1200L, issued.get("discountAmountMinor"));
        assertEquals("premium-policy", issued.get("appliedDiscountId"));

        premiumPolicyActive.set(false);
        try {
            assertEquals(issued, reservations.quote(premium));
            var afterCancellation = premium.deepCopy().put("orderId", "discount-after-cancellation");
            assertEquals(12000L, reservations.quote(afterCancellation).get("amountMinor"));
        } finally {
            premiumPolicyActive.set(true);
        }
    }

    private tools.jackson.databind.node.ObjectNode quoteRequest(String orderId, String roomId) {
        var arrival = java.time.LocalDate.now(java.time.ZoneId.of("Asia/Tokyo")).plusDays(10);
        return json.createObjectNode().put("originSquadId", "SQUAD-10").put("orderId", orderId)
                .put("providerId", "owner").put("roomId", roomId).put("checkInDate", arrival.toString())
                .put("checkOutDate", arrival.plusDays(2).toString()).put("roomQuantity", 1)
                .put("adults", 2).put("children", 0).put("membershipTier", "STANDARD");
    }

    private tools.jackson.databind.node.ObjectNode quoteAndCapture(String orderId) {
        var request = quoteRequest(orderId, "joint-room");
        var quote = reservations.quote(request);
        assertEquals(12000L, quote.get("amountMinor"));
        request.put("quoteId", (String) quote.get("quoteId")).put("customerId", "joint-guest");
        request.putObject("payment").put("paymentId", orderId + "-payment").put("status", "CAPTURED")
                .put("amountMinor", 12000).put("currency", "USD").put("providerReference", orderId + "-capture")
                .put("capturedAt", java.time.Instant.now().toString());
        return request;
    }

    private tools.jackson.databind.node.ObjectNode settlement(tools.jackson.databind.JsonNode order,
            String bookingId, Reservations.Decision decision) {
        return json.createObjectNode().put("originSquadId", "SQUAD-10").put("orderId", order.get("orderId").asString())
                .put("bookingId", bookingId).put("paymentActionId", decision.paymentActionId())
                .put("action", decision.action()).put("amountMinor", decision.amountMinor())
                .put("currency", decision.currency()).put("settlementRevision", 1);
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

    @Test void historicalFailedRefundUsesItsAuthorizedAmountAndRecoversTheOriginalTimeOnReplay() throws Exception {
        var request = quoteAndCapture("historical-refund");
        String bookingId = (String) reservations.create(request).get("bookingId");
        workflow.cancel("Bearer demo", bookingId, new WorkflowController.Cancellation("Unavailable"));
        var decision = (Reservations.Decision) reservations.status(request).get("paymentDecision");
        var pending = workflow.detail("Bearer demo", bookingId);
        assertEquals("REFUND_PENDING", pending.path("paymentStatus").asString());
        assertEquals(120, pending.path("refundAmount").asInt());
        var failed = settlement(request, bookingId, decision).put("settlementRevision", 2);
        failed.putObject("customerRefund").put("status", "FAILED").put("failureCode", "card_expired");
        failed.putObject("providerRecovery").put("status", "NOT_REQUIRED");

        db.update("""
                UPDATE booking_payment_action SET revision=2,payload=?::jsonb WHERE action_id=?
                """, failed.toString(), decision.paymentActionId());
        db.update("""
                UPDATE booking_workflow SET snapshot=(snapshot - 'refundAmount' - 'refundUpdatedAt') ||
                    '{"paymentStatus":"FAILED","refundFailureReason":"card_expired","totalPrice":180}'::jsonb
                WHERE booking_id=?
                """, bookingId);

        var detail = workflow.detail("Bearer demo", bookingId);
        assertEquals(120, detail.path("refundAmount").asInt());
        assertEquals(180, detail.path("totalPrice").asInt());
        assertFalse(detail.hasNonNull("refundUpdatedAt"));
        var row = workflow.list("Bearer demo","CANCELLED",bookingId,null,null,null,null,null,"requested-desc")
                .items().getFirst();
        assertEquals(120, row.path("refundAmount").asInt());
        assertEquals(404, assertThrows(ResponseStatusException.class,
                () -> workflow.detail("Bearer other", bookingId)).getStatusCode().value());

        replaySettlement(failed.deepCopy().put("settlementRevision", 1), "2026-12-20T02:00:00Z");
        var differentPayload = failed.deepCopy();
        differentPayload.putObject("customerRefund").put("status", "FAILED").put("failureCode", "another_code");
        assertEquals(409, assertThrows(ResponseStatusException.class,
                () -> replaySettlement(differentPayload, "2026-12-20T03:00:00Z")).getStatusCode().value());
        assertFalse(workflow.detail("Bearer demo", bookingId).hasNonNull("refundUpdatedAt"));

        replaySettlement(failed, "2026-12-20T04:00:00Z");
        replaySettlement(failed, "2026-12-20T05:00:00Z");
        var recovered = workflow.detail("Bearer demo", bookingId);
        assertEquals("FAILED", recovered.path("paymentStatus").asString());
        assertEquals("card_expired", recovered.path("refundFailureReason").asString());
        assertEquals("2026-12-20T04:00:00Z", recovered.path("refundUpdatedAt").asString());
        assertEquals(2L, db.queryForObject("SELECT revision FROM booking_payment_action WHERE action_id=?",
                Long.class, decision.paymentActionId()));
    }

    private void replaySettlement(tools.jackson.databind.JsonNode body, String occurredAt) throws Exception {
        var message = new ConsumerRecord<>(ReservationKafka.SETTLEMENT, 0, 0L,
                body.path("orderId").asString(), body.toString());
        message.headers().add("occurredAt", occurredAt.getBytes(StandardCharsets.UTF_8));
        kafka.consume(message);
    }
}
