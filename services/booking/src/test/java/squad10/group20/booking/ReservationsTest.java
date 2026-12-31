package squad10.group20.booking;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;
import static org.junit.jupiter.api.Assertions.*;

/** Quotes, paid orders, decisions and money, as agreed in api-contract (customer-provider.asyncapi.yaml, issues #24, #27, #28). */
class ReservationsTest extends BookingAppTest {
    private static void refused(int status, Executable call) {
        assertEquals(status,assertThrows(ResponseStatusException.class,call).getStatusCode().value());
    }

    private static String errorCode(Map<String,Object> reply) {
        return ((Reservations.Failure) reply.get("error")).errorCode();
    }

    private JsonNode tree(Object value) { return json.readTree(json.writeValueAsString(value)); }

    /** Runs both at the same moment and returns what each answered, or its error. */
    private static List<Object> together(Callable<?> first, Callable<?> second) throws Exception {
        try (var pool = Executors.newFixedThreadPool(2)) {
            var start = new CyclicBarrier(2);
            var calls = List.of(first,second).stream().map(call -> pool.submit(() -> {
                start.await(5,TimeUnit.SECONDS);
                try {
                    return (Object) call.call();
                } catch (Exception failure) {
                    return failure;
                }
            })).toList();
            return List.of(calls.get(0).get(20,TimeUnit.SECONDS),calls.get(1).get(20,TimeUnit.SECONDS));
        }
    }

    // Quotes

    @ParameterizedTest
    @CsvSource({
            "10.09, 15, 1, 1, 858, 151",      // the example of issue #24: 1.5135 is rounded to 1.51
            "99.97, 15, 3, 2, 50985, 8997",   // rounded once over the stay, not per night
            "33.335, 50, 1, 1, 1667, 1667"})
    void aPremiumQuoteTakesTheDiscountOffOnce(String price, int percentage, int nights, int rooms, long total, long discount) {
        PROPERTY.offer = offer(price,percentage);
        var request = premium(Instant.now().plus(90,ChronoUnit.DAYS)).put("roomQuantity",rooms)
                .put("checkOutDate",CHECK_IN.plusDays(nights).toString());
        var quote = reservations.quote(request);
        assertEquals("QUOTED",quote.get("status"));
        assertEquals("USD",quote.get("currency"));
        assertEquals(total,quote.get("amountMinor"));
        assertEquals(discount,quote.get("discountAmountMinor"));
        assertEquals("package-1",quote.get("appliedDiscountId"));
    }

    @Test void onlyAPremiumCustomerGetsTheDiscount() {
        PROPERTY.offer = offer("100.00",15);
        var standard = reservations.quote(stay());
        assertEquals(30000L,standard.get("amountMinor"));
        assertNull(standard.get("appliedDiscountId"));
        assertEquals(0L,standard.get("discountAmountMinor"));

        order = "order-"+UUID.randomUUID();
        var ended = reservations.quote(premium(Instant.now().minusSeconds(1)));
        assertEquals(30000L,ended.get("amountMinor"));
        assertNull(ended.get("appliedDiscountId"));

        order = "order-"+UUID.randomUUID();
        PROPERTY.offer = offer("100.00",null);
        var withoutPackage = reservations.quote(premium(Instant.now().plusSeconds(3600)));
        assertEquals(30000L,withoutPackage.get("amountMinor"));
        assertNull(withoutPackage.get("appliedDiscountId"));
    }

    @Test void aQuoteLastsTenMinutesOrUntilTheMembershipEnds() {
        PROPERTY.offer = offer("100.00",15);
        var before = Instant.now();
        var expires = Instant.parse((String) reservations.quote(stay()).get("expiresAt"));
        assertFalse(expires.isBefore(before.plusSeconds(600)));
        assertFalse(expires.isAfter(Instant.now().plusSeconds(600)));

        order = "order-"+UUID.randomUUID();
        var membershipEnds = Instant.now().plusSeconds(120);
        assertEquals(membershipEnds.toString(),reservations.quote(premium(membershipEnds)).get("expiresAt"));
    }

    @Test void askingAgainGivesTheSameQuoteEvenIfThePriceChanged() {
        var first = reservations.quote(stay());
        PROPERTY.offer = offer("250.00",null);
        assertEquals(first,reservations.quote(stay()));
        PROPERTY.down = true;
        assertEquals(first,reservations.quote(stay()));
        PROPERTY.down = false;
        refused(400,() -> reservations.quote(stay().put("checkOutDate",CHECK_IN.plusDays(4).toString())));
        assertEquals(first,reservations.quote(stay()));
    }

    @Test void aStayThatDoesNotFitGetsNoQuoteAndCanBeAskedAgain() {
        assertEquals("ERR_ROOM_UNAVAILABLE",errorCode(reservations.quote(stay().put("adults",3))));
        assertEquals("ERR_ROOM_UNAVAILABLE",errorCode(reservations.quote(stay().put("roomQuantity",6).put("adults",6))));
        var past = LocalDate.now().minusDays(3);
        var tooLate = reservations.quote(stay().put("checkInDate",past.toString()).put("checkOutDate",past.plusDays(2).toString()));
        assertEquals("REJECTED",tooLate.get("status"));
        assertEquals("ERR_ROOM_UNAVAILABLE",errorCode(tooLate));
        PROPERTY.offer = null;
        assertEquals("ERR_ROOM_NOT_FOUND",errorCode(reservations.quote(stay())));

        PROPERTY.offer = offer("100.00",null);
        assertEquals("QUOTED",reservations.quote(stay()).get("status"));
    }

    @ParameterizedTest
    @ValueSource(strings={
            "{\"checkOutDate\":\"%in\"}", "{\"checkOutDate\":\"%in+31\"}", "{\"checkInDate\":\"next week\"}",
            "{\"adults\":0}", "{\"children\":-1}", "{\"roomQuantity\":0}", "{\"roomQuantity\":3}", "{\"roomQuantity\":1.5}",
            "{\"adults\":\"2\"}", "{\"adults\":99999999999}", "{\"membershipTier\":\"GOLD\"}", "{\"membershipTier\":\"PREMIUM\"}",
            "{\"roomId\":\" \"}", "{\"providerId\":null}"})
    void aRequestOutsideTheRulesIsABadRequest(String change) {
        var request = stay();
        json.readTree(change.replace("%in+31",CHECK_IN.plusDays(31).toString()).replace("%in",CHECK_IN.toString()))
                .properties().forEach(field -> request.set(field.getKey(),field.getValue()));
        refused(400,() -> reservations.quote(request));
        assertEquals("UNKNOWN",status().path("result").asString());
    }

    @Test void thirtyNightsAndOneRoomPerGuestAreAllowed() {
        assertEquals("QUOTED",reservations.quote(stay().put("roomQuantity",2)
                .put("checkOutDate",CHECK_IN.plusDays(30).toString())).get("status"));
    }

    // Paid orders

    @Test void aPaidQuoteBecomesOneBookingThatWaitsForApproval() {
        PROPERTY.offer = offer("99.97",15);
        var stay = premium(Instant.now().plus(30,ChronoUnit.DAYS)).put("roomQuantity",2).put("adults",3).put("children",1);
        var paid = paid(stay,reservations.quote(stay));
        var reply = reservations.create(paid);
        assertEquals("PENDING_APPROVAL",reply.get("bookingStatus"));
        assertEquals(1,reply.get("revision"));
        assertEquals(CHECK_IN.toString(),reply.get("reviewEligibleFrom"));
        assertFalse(reply.containsKey("paymentDecision"));

        var shown = get("/"+reply.get("bookingId")).body();
        assertEquals("PENDING",shown.path("status").asString());
        assertEquals("HELD",shown.path("paymentStatus").asString());
        assertEquals("Aiko Tanaka",shown.path("guestName").asString());
        assertTrue(shown.path("premiumMember").asBoolean());
        assertEquals("Osaka Namba",shown.path("branchName").asString());
        assertEquals("Deluxe twin",shown.path("roomName").asString());
        assertEquals(2,shown.path("roomCount").asInt());
        assertEquals(3,shown.path("adults").asInt());
        assertEquals(1,shown.path("children").asInt());
        assertEquals(CHECK_IN.toString(),shown.path("checkIn").asString());
        assertEquals(CHECK_IN.plusDays(3).toString(),shown.path("checkOut").asString());
        assertEquals("509.85",shown.path("totalPrice").asString());
        assertEquals("USD",shown.path("currency").asString());
        assertEquals("Winter",shown.path("discount").path("name").asString());
        assertEquals("89.97",shown.path("discount").path("amount").asString());

        // The reply got lost, so the Customer Portal sends the order again.
        assertEquals(reply,reservations.create(paid));
        assertEquals(1,bookings());
        assertEquals(3,PROPERTY.free.get(room()));
        assertEquals(List.of(),moneyDecisions());
        assertEquals("FOUND",status().path("result").asString());
        assertEquals("PENDING_APPROVAL",status().at("/reservation/bookingStatus").asString());
    }

    @Test void theSameOrderSentTwiceAtOnceMakesOneBooking() throws Exception {
        var paid = paidOrder();
        var answers = together(() -> reservations.create(paid),() -> reservations.create(paid));
        assertEquals(answers.get(0),answers.get(1));
        assertEquals(1,bookings());
        assertEquals(4,PROPERTY.free.get(room()));
    }

    @Test void anOrderKeepsItsCustomerAndItsPayment() {
        var paid = paidOrder();
        reservations.create(paid);
        refused(400,() -> reservations.create(paid.deepCopy().put("customerId","customer-2")));
        var otherCapture = paid.deepCopy();
        ((ObjectNode) otherCapture.path("payment")).put("providerReference","pi_other");
        refused(400,() -> reservations.create(otherCapture));
        assertEquals(1,bookings());
        assertEquals(List.of(),moneyDecisions());
    }

    @ParameterizedTest
    @ValueSource(strings={"status=PENDING","currency=dollars","capturedAt=%future","capturedAt=2020-01-01T00:00:00Z",
            "providerReference= ","paymentId="})
    void withoutAGoodCaptureNothingIsBookedOrRefunded(String change) {
        var paid = paidOrder();
        var part = change.split("=",-1);
        ((ObjectNode) paid.path("payment")).put(part[0],part[1].replace("%future",Instant.now().plusSeconds(60).toString()));
        refused(400,() -> reservations.create(paid));
        assertEquals("UNKNOWN",status().path("result").asString());
        assertEquals(0,bookings());
        assertEquals(List.of(),moneyDecisions());
        assertEquals(5,PROPERTY.free.get(room()));
    }

    @Test void anOrderThatWasNeverQuotedIsRefused() {
        var paid = paidOrder().put("orderId","order-"+UUID.randomUUID());
        refused(400,() -> reservations.create(paid));
    }

    private void assertRefunded(Map<String,Object> reply, String code, String amount) {
        assertEquals("REJECTED",reply.get("bookingStatus"));
        assertNull(reply.get("bookingId"));
        assertEquals(code,errorCode(reply));
        assertEquals(List.of("REFUND "+amount),moneyDecisions());
        assertEquals(0,bookings());

        var told = outcomes();
        assertEquals(1,told.size());
        assertEquals("REJECTED",told.getFirst().path("bookingStatus").asString());
        assertTrue(told.getFirst().path("bookingId").isNull());
        var status = status();
        assertEquals("TERMINAL_REJECTION",status.path("result").asString());
        assertEquals(code,status.path("rejectionCode").asString());
        // One decision everywhere, so that the money goes back only once.
        assertEquals(tree(reply.get("paymentDecision")),status.path("paymentDecision"));
        assertEquals(tree(reply.get("paymentDecision")),told.getFirst().path("paymentDecision"));
    }

    @Test void aWrongAmountIsRefundedAsItWasPaid() {
        var paid = paidOrder();
        ((ObjectNode) paid.path("payment")).put("amountMinor",29999);
        assertRefunded(reservations.create(paid),"ERR_PRICE_MISMATCH","29999 USD");
        assertEquals(0,PROPERTY.holds);
    }

    @Test void aWrongCurrencyIsRefundedInThatCurrency() {
        var paid = paidOrder();
        ((ObjectNode) paid.path("payment")).put("currency","EUR");
        assertRefunded(reservations.create(paid),"ERR_PRICE_MISMATCH","30000 EUR");
    }

    @Test void anOrderThatDiffersFromItsQuoteIsRefunded() {
        assertRefunded(reservations.create(paidOrder().put("adults",1)),"ERR_PRICE_MISMATCH","30000 USD");
        order = "order-"+UUID.randomUUID();
        assertRefunded(reservations.create(paidOrder().put("quoteId","another-quote")),"ERR_PRICE_MISMATCH","30000 USD");
    }

    private Map<String,Object> createWithExpiry(int millisAfterCapture) {
        var paid = paidOrder();
        var expires = Instant.parse(paid.at("/payment/capturedAt").asString()).plusMillis(millisAfterCapture);
        db.update("UPDATE reservation_order SET quote=jsonb_set(quote,'{expiresAt}',to_jsonb(?::text)) WHERE order_id=?",expires.toString(),order);
        return reservations.create(paid);
    }

    @Test void thePaymentHasToBeCapturedBeforeTheQuoteEnds() {
        // It arrives after the end, but the money was captured in time.
        assertEquals("PENDING_APPROVAL",createWithExpiry(1).get("bookingStatus"));
        order = "order-"+UUID.randomUUID();
        PROPERTY.free.put(room(),5);
        assertRefunded(createWithExpiry(0),"ERR_QUOTE_EXPIRED","30000 USD");
    }

    @Test void aSoldOutRoomIsRefundedForGood() {
        var paid = paidOrder();
        PROPERTY.free.put(room(),0);
        var reply = reservations.create(paid);
        assertRefunded(reply,"ERR_ROOM_UNAVAILABLE","30000 USD");
        // A room comes free and the same order arrives late: the refund stands.
        PROPERTY.free.put(room(),5);
        assertEquals(tree(reply),tree(reservations.create(paid)));
        assertRefunded(reply,"ERR_ROOM_UNAVAILABLE","30000 USD");
        assertEquals(5,PROPERTY.free.get(room()));
    }

    @Test void anArchivedRoomTakesNoBooking() {
        var paid = paidOrder();
        db.update("INSERT INTO booking_room(provider_id,room_id,closed) VALUES (?,?,true)",OWNER,room());
        assertRefunded(reservations.create(paid),"ERR_ROOM_UNAVAILABLE","30000 USD");
        assertEquals(0,PROPERTY.holds);
    }

    @Test void twoCustomersWhoWantTheLastRoomGetOneBookingAndOneRefund() throws Exception {
        String lastRoom = room();
        PROPERTY.free.put(lastRoom,1);
        var first = paidOrder();
        String firstOrder = order;
        order = "order-"+UUID.randomUUID();
        var stay = stay().put("roomId",lastRoom);
        var second = paid(stay,reservations.quote(stay)).put("customerId","customer-2");

        var answers = together(() -> reservations.create(first),() -> reservations.create(second)).stream().map(this::tree).toList();
        var states = answers.stream().map(answer -> answer.path("bookingStatus").asString()).sorted().toList();
        assertEquals(List.of("PENDING_APPROVAL","REJECTED"),states);
        var refused = answers.stream().filter(answer -> answer.path("bookingId").isNull()).findFirst().orElseThrow();
        assertEquals("ERR_ROOM_UNAVAILABLE",refused.at("/error/errorCode").asString());
        assertEquals("REFUND",refused.at("/paymentDecision/action").asString());
        assertEquals(1,db.queryForObject("SELECT count(*) FROM booking_payment_action WHERE order_id IN (?,?)",Integer.class,firstOrder,order));
        assertEquals(1,db.queryForObject("SELECT count(*) FROM booking_workflow WHERE room_id=?",Integer.class,lastRoom));
    }

    @Test void whilePropertyIsDownNothingIsDecidedAndTheOrderCanBeSentAgain() {
        var paid = paidOrder();
        PROPERTY.down = true;
        assertThrows(Exception.class,() -> reservations.create(paid));
        assertEquals("UNKNOWN",status().path("result").asString());
        assertEquals(List.of(),moneyDecisions());
        PROPERTY.down = false;
        assertEquals("PENDING_APPROVAL",reservations.create(paid).get("bookingStatus"));
        assertEquals(1,bookings());
    }

    @Test void onePaymentPaysForOneOrder() {
        var first = paidOrder();
        reservations.create(first);
        order = "order-"+UUID.randomUUID();
        PROPERTY.free.put(room(),5);
        var second = paidOrder();
        second.set("payment",((ObjectNode) first.path("payment")).deepCopy().put("capturedAt",Instant.now().toString()));
        assertThrows(Exception.class,() -> reservations.create(second));
        assertEquals(0,bookings());
        assertEquals("UNKNOWN",status().path("result").asString());
    }

    // The receptionist decides

    @Test void approvingReleasesTheMoneyOnce() {
        String id = booked();
        var approved = post("/"+id+"/approval");
        assertEquals(200,approved.status());
        assertEquals("CONFIRMED",approved.body().path("status").asString());
        // The money is only paid out once the Customer Portal says so.
        assertEquals("HELD",approved.body().path("paymentStatus").asString());
        assertFalse(approved.body().path("decidedAt").isMissingNode());
        assertEquals(List.of("RELEASE 30000 USD"),moneyDecisions());

        var told = outcomes().getFirst();
        assertEquals(id,told.path("bookingId").asString());
        assertEquals("CONFIRMED",told.path("bookingStatus").asString());
        assertEquals("RECEPTIONIST",told.path("decidedByRole").asString());
        assertEquals(CUSTOMER,told.path("customerId").asString());
        assertEquals(OWNER,told.path("providerId").asString());
        assertEquals("Sakura Stay",told.path("providerName").asString());
        assertEquals(CHECK_IN.toString(),told.path("reviewEligibleFrom").asString());
        assertEquals(2,told.path("revision").asInt());
        assertEquals(told.path("paymentDecision"),status().path("paymentDecision"));
        assertEquals("CONFIRMED",status().at("/reservation/bookingStatus").asString());

        assertEquals(200,post("/"+id+"/approval").status());
        assertEquals(List.of("RELEASE 30000 USD"),moneyDecisions());
        assertEquals(1,outcomes().size());
    }

    @Test void cancellingReturnsTheMoneyAndTheRoomOnce() {
        String id = booked();
        var cancelled = send(OWNER,"POST","/"+id+"/cancellation","{\"reason\":\"The kitchen is being repaired\"}");
        assertEquals(200,cancelled.status());
        assertEquals("CANCELLED",cancelled.body().path("status").asString());
        assertEquals("PROVIDER",cancelled.body().path("cancelledBy").asString());
        assertEquals("REFUND_PENDING",cancelled.body().path("paymentStatus").asString());
        var told = outcomes().getFirst();
        assertEquals("CANCELLED_BY_PROVIDER",told.path("bookingStatus").asString());
        assertEquals("RECEPTIONIST",told.path("decidedByRole").asString());
        assertEquals("The kitchen is being repaired",told.path("reason").asString());
        assertTrue(told.path("reviewEligibleFrom").isNull());

        assertEquals(200,post("/"+id+"/cancellation").status());
        assertEquals(List.of("REFUND 30000 USD"),moneyDecisions());
        assertEquals(1,db.queryForObject("SELECT count(*) FROM booking_outbox WHERE order_id=? AND kind='INVENTORY_RELEASE'",Integer.class,order));
    }

    @Test void aConfirmedBookingCanStillBeCancelledButNotTheOtherWayRound() {
        String id = booked();
        post("/"+id+"/approval");
        assertEquals(200,post("/"+id+"/cancellation").status());
        assertEquals(List.of("RELEASE 30000 USD","REFUND 30000 USD"),moneyDecisions());
        assertEquals(List.of(2,3),outcomes().stream().map(told -> told.path("revision").asInt()).toList());
        assertEquals(409,post("/"+id+"/approval").status());
        assertEquals("CANCELLED",get("/"+id).body().path("status").asString());
        assertEquals(2,moneyDecisions().size());
    }

    @Test void approvingAndCancellingAtTheSameMomentLeavesOneClearResult() throws Exception {
        String id = booked();
        var answers = together(() -> post("/"+id+"/approval").status(),() -> post("/"+id+"/cancellation").status());
        assertEquals(200,answers.get(1));
        assertEquals("CANCELLED",get("/"+id).body().path("status").asString());
        assertEquals(answers.get(0).equals(200) ? List.of("RELEASE 30000 USD","REFUND 30000 USD") : List.of("REFUND 30000 USD"),moneyDecisions());
        assertTrue(List.of(200,409).contains((Integer) answers.get(0)),answers.toString());
    }

    @Test void anotherProviderCannotSeeOrDecideABooking() {
        String id = booked();
        assertEquals(404,send("other","GET","/"+id,null).status());
        for (String action : List.of("approval","cancellation","archive"))
            assertEquals(404,send("other","POST","/"+id+"/"+action,null).status(),action);
        assertEquals("PENDING",get("/"+id).body().path("status").asString());
        assertEquals(List.of(),moneyDecisions());
    }

    @Test void anArchivedBookingIsClosedForTheProviderButNotForTheGuest() {
        String id = booked();
        assertEquals(409,post("/"+id+"/archive").status());
        post("/"+id+"/approval");
        var archived = post("/"+id+"/archive");
        assertEquals(200,archived.status());
        assertTrue(archived.body().path("archived").asBoolean());
        assertEquals("CONFIRMED",archived.body().path("status").asString());
        assertEquals(409,post("/"+id+"/cancellation").status());
        assertEquals(List.of("RELEASE 30000 USD"),moneyDecisions());
        assertEquals("ACCEPTED",reservations.cancel(cancellation(id)).get("decision"));
        assertEquals(List.of("RELEASE 30000 USD","REFUND 30000 USD"),moneyDecisions());
        assertTrue(get("/"+id).body().path("archived").asBoolean());
    }

    @Test void aReasonHasALimit() {
        String id = booked();
        assertEquals(400,send(OWNER,"POST","/"+id+"/cancellation","{\"reason\":\""+"a".repeat(501)+"\"}").status());
        assertEquals("PENDING",get("/"+id).body().path("status").asString());
        assertEquals(200,send(OWNER,"POST","/"+id+"/cancellation","{\"reason\":\""+"a".repeat(500)+"\"}").status());
    }

    // The guest cancels

    @Test void theGuestCancelsOnceHoweverOftenItIsSent() {
        String id = booked();
        var reply = reservations.cancel(cancellation(id));
        assertEquals("ACCEPTED",reply.get("decision"));
        assertEquals(id,reply.get("bookingId"));
        assertEquals("CANCELLED_BY_CUSTOMER",reply.get("bookingStatus"));
        assertEquals(reply,reservations.cancel(cancellation(id)));
        assertEquals(List.of("REFUND 30000 USD"),moneyDecisions());
        assertEquals("CUSTOMER",outcomes().getFirst().path("decidedByRole").asString());
        assertEquals("CUSTOMER",get("/"+id).body().path("cancelledBy").asString());
    }

    @Test void onlyTheGuestOfTheBookingCanCancelIt() {
        String id = booked();
        refused(400,() -> reservations.cancel(cancellation(id).put("customerId","customer-2")));
        refused(400,() -> reservations.cancel(cancellation("another-booking")));
        refused(400,() -> reservations.cancel(cancellation(id).put("cancelledBy","PROVIDER")));
        refused(400,() -> reservations.cancel(cancellation(id).put("reason","a".repeat(501))));
        assertEquals("PENDING",get("/"+id).body().path("status").asString());
        assertEquals(List.of(),moneyDecisions());
    }

    @Test void theGuestIsToldWhenTheProviderWasFirst() {
        String id = booked();
        post("/"+id+"/cancellation");
        var reply = reservations.cancel(cancellation(id));
        assertEquals("REJECTED",reply.get("decision"));
        assertEquals("ERR_ALREADY_CANCELLED",errorCode(reply));
        assertEquals(List.of("REFUND 30000 USD"),moneyDecisions());
    }

    @Test void cancellingBeforeTheOrderArrivedClosesItForGood() {
        var paid = paidOrder();
        var early = cancellation(null);
        early.set("payment",paid.path("payment"));
        var reply = reservations.cancel(early);
        assertEquals("TERMINAL_REJECTION",reply.get("decision"));
        assertEquals("ERR_CANCELLED_BEFORE_CREATE",reply.get("rejectionCode"));
        assertEquals(1,reply.get("revision"));
        assertEquals(reply,reservations.cancel(early));

        var late = reservations.create(paid);
        assertRefunded(late,"ERR_CANCELLED_BEFORE_CREATE","30000 USD");
        assertEquals(reply.get("paymentDecision"),late.get("paymentDecision"));
        assertEquals(0,PROPERTY.holds);
    }

    @Test void aCancellationThatCannotBeCheckedPromisesNoRefund() {
        var unknown = cancellation(null);
        unknown.set("payment",json.createObjectNode());
        assertEquals("OUTCOME_UNKNOWN",reservations.cancel(unknown).get("decision"));

        var paid = paidOrder();
        assertEquals("OUTCOME_UNKNOWN",reservations.cancel(cancellation("a-booking-we-never-made")).get("decision"));
        var wrongAmount = cancellation(null);
        wrongAmount.set("payment",((ObjectNode) paid.path("payment")).deepCopy().put("amountMinor",1));
        assertEquals("OUTCOME_UNKNOWN",reservations.cancel(wrongAmount).get("decision"));
        assertEquals(List.of(),moneyDecisions());
        assertEquals("PENDING_APPROVAL",reservations.create(paid).get("bookingStatus"));
    }

    @Test void aGuestWhoNeverGotTheBookingIdCanCancelWithTheirPayment() {
        var paid = paidOrder();
        String id = (String) reservations.create(paid).get("bookingId");
        var cancel = cancellation(null);
        cancel.set("payment",paid.path("payment"));
        var reply = reservations.cancel(cancel);
        assertEquals("ACCEPTED",reply.get("decision"));
        assertEquals(id,reply.get("bookingId"));
    }

    // The Customer Portal reports what happened to the money

    private ObjectNode settlement(int revision, String status) {
        return settlement(outcomes().getLast(),revision,status);
    }

    private ObjectNode settlement(JsonNode outcome, int revision, String status) {
        var decision = outcome.path("paymentDecision");
        boolean release = decision.path("action").asString().equals("RELEASE");
        var body = json.createObjectNode().put("originSquadId","SQUAD-10").put("orderId",order)
                .put("paymentActionId",decision.path("paymentActionId").asString()).put("action",decision.path("action").asString())
                .put("amountMinor",decision.path("amountMinor").asLong()).put("currency",decision.path("currency").asString())
                .put("settlementRevision",revision);
        body.set("bookingId",outcome.path("bookingId"));
        body.set(release ? "releaseResult" : "customerRefund",json.createObjectNode().put("status",status));
        if (!release) body.set("providerRecovery",json.createObjectNode().put("status","NOT_REQUIRED"));
        return body;
    }

    private String paymentStatus(String id) { return get("/"+id).body().path("paymentStatus").asString(); }

    @Test void aBookingShowsWhatReallyHappenedToThePayout() {
        String id = booked();
        post("/"+id+"/approval");
        reservations.settlement(settlement(1,"PENDING"));
        assertEquals("HELD",paymentStatus(id));
        reservations.settlement(settlement(2,"FAILED"));
        assertEquals("FAILED",paymentStatus(id));
        assertEquals("CONFIRMED",get("/"+id).body().path("status").asString());
        reservations.settlement(settlement(3,"SUCCEEDED"));
        assertEquals("RELEASED",paymentStatus(id));
    }

    @Test void aBookingShowsWhatReallyHappenedToTheRefund() {
        String id = booked();
        post("/"+id+"/cancellation");
        reservations.settlement(settlement(1,"PENDING"));
        assertEquals("REFUND_PENDING",paymentStatus(id));
        var failed = settlement(2,"FAILED");
        ((ObjectNode) failed.path("customerRefund")).put("failureCode","EXPIRED_CARD");
        reservations.settlement(failed);
        assertEquals("FAILED",paymentStatus(id));
        assertEquals("EXPIRED_CARD",get("/"+id).body().path("refundFailureReason").asString());
        reservations.settlement(settlement(3,"SUCCEEDED"));
        assertEquals("REFUNDED",paymentStatus(id));
        var reason = get("/"+id).body().path("refundFailureReason");
        assertTrue(reason.isNull() || reason.isMissingNode(),"the old reason is gone");
    }

    @Test void anOldOrRepeatedReportChangesNothing() {
        String id = booked();
        post("/"+id+"/cancellation");
        reservations.settlement(settlement(5,"SUCCEEDED"));
        reservations.settlement(settlement(5,"SUCCEEDED"));
        reservations.settlement(settlement(4,"FAILED"));
        assertEquals("REFUNDED",paymentStatus(id));
        refused(400,() -> reservations.settlement(settlement(6,"FAILED")));
        assertEquals("REFUNDED",paymentStatus(id));
    }

    @Test void aLatePayoutReportDoesNotHideTheRefund() {
        String id = booked();
        post("/"+id+"/approval");
        var release = outcomes().getFirst();
        post("/"+id+"/cancellation");
        reservations.settlement(settlement(release,1,"SUCCEEDED"));
        assertEquals("REFUND_PENDING",paymentStatus(id));
        reservations.settlement(settlement(1,"SUCCEEDED"));
        assertEquals("REFUNDED",paymentStatus(id));
    }

    @Test void aRefundWithoutABookingIsRecordedToo() {
        PROPERTY.free.put(room(),0);
        reservations.create(paidOrder());
        reservations.settlement(settlement(1,"SUCCEEDED"));
        assertEquals(1L,db.queryForObject("SELECT revision FROM booking_payment_action WHERE order_id=?",Long.class,order));
    }

    @ParameterizedTest
    @ValueSource(strings={"{\"amountMinor\":1}","{\"currency\":\"EUR\"}","{\"action\":\"REFUND\"}","{\"paymentActionId\":\"other\"}",
            "{\"bookingId\":\"other\"}","{\"orderId\":\"other\"}","{\"settlementRevision\":0}","{\"settlementRevision\":\"1\"}",
            "{\"amountMinor\":\"30000\"}","{\"releaseResult\":{\"status\":\"DONE\"}}","{\"releaseResult\":null}",
            "{\"customerRefund\":{\"status\":\"SUCCEEDED\"}}"})
    void aReportThatDoesNotMatchADecisionIsRefused(String change) {
        String id = booked();
        post("/"+id+"/approval");
        var report = settlement(1,"SUCCEEDED");
        json.readTree(change).properties().forEach(field -> report.set(field.getKey(),field.getValue()));
        refused(400,() -> reservations.settlement(report));
        assertEquals("HELD",paymentStatus(id));
    }
}
