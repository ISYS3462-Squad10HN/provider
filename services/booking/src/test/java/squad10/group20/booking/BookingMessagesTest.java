package squad10.group20.booking;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CopyOnWriteArrayList;
import org.apache.kafka.clients.consumer.Consumer;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.kafka.KafkaException;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.kafka.listener.MessageListenerContainer;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** The Kafka messages between the Customer Portal and booking: topics, headers, repeats and outages. */
class BookingMessagesTest extends BookingAppTest {
    @Autowired ReservationKafka listener;
    @Autowired DefaultErrorHandler errors;
    @Autowired PlatformTransactionManager transactions;
    private final List<ProducerRecord<String,String>> sent = new CopyOnWriteArrayList<>();
    private volatile boolean kafkaDown;

    @BeforeEach void kafkaKeepsWhatIsSent() {
        kafkaDown = false;
        when(kafka.send(any(ProducerRecord.class))).thenAnswer(call -> {
            if (kafkaDown) return CompletableFuture.failedFuture(new KafkaException("down"));
            sent.add(call.getArgument(0));
            return CompletableFuture.completedFuture(null);
        });
    }

    private ConsumerRecord<String,String> request(String operation, JsonNode body) {
        var record = new ConsumerRecord<String,String>("rs.cp.pp."+operation+".request",0,0,order,body.toString());
        Map.of("correlationId",UUID.randomUUID().toString(),"idempotencyKey",UUID.randomUUID().toString(),
                "replyTo","rs.pp.cp."+operation+".reply","sentAt",Instant.now().toString())
                .forEach((name,value) -> record.headers().add(name,value.getBytes(StandardCharsets.UTF_8)));
        return record;
    }

    private static String header(org.apache.kafka.common.header.Headers headers, String name) {
        var header = headers.lastHeader(name);
        return header==null ? null : new String(header.value(),StandardCharsets.UTF_8);
    }

    private JsonNode answer(String operation, JsonNode body) throws Exception {
        sent.clear();
        var request = request(operation,body);
        request.headers().add("traceparent","00-trace".getBytes(StandardCharsets.UTF_8));
        listener.consume(request);
        assertEquals(1,sent.size());
        var reply = sent.getFirst();
        assertEquals("rs.pp.cp."+operation+".reply",reply.topic());
        assertEquals(order,reply.key());
        assertEquals(header(request.headers(),"correlationId"),header(reply.headers(),"correlationId"));
        assertEquals("00-trace",header(reply.headers(),"traceparent"));
        return json.readTree(reply.value());
    }

    @Test void aStayIsQuotedBookedLookedUpAndCancelledOverKafka() throws Exception {
        var quote = answer("booking-quote",stay());
        assertEquals("QUOTED",quote.path("status").asString());
        assertTrue(quote.path("appliedDiscountId").isNull());
        var paid = paid(stay(),Map.of("quoteId",quote.path("quoteId").asString(),"amountMinor",quote.path("amountMinor").asLong()));
        var created = answer("booking-create",paid);
        assertEquals("PENDING_APPROVAL",created.path("bookingStatus").asString());
        String id = created.path("bookingId").asString();
        var status = answer("booking-status",json.createObjectNode().put("originSquadId","SQUAD-10").put("orderId",order));
        assertEquals(id,status.at("/reservation/bookingId").asString());
        assertEquals("ACCEPTED",answer("booking-cancel",cancellation(id)).path("decision").asString());

        var outcome = outcomes().getFirst();
        var report = json.createObjectNode().put("originSquadId","SQUAD-10").put("orderId",order).put("bookingId",id)
                .put("paymentActionId",outcome.at("/paymentDecision/paymentActionId").asString()).put("action","REFUND")
                .put("amountMinor",30000).put("currency","USD").put("settlementRevision",1);
        report.set("customerRefund",json.createObjectNode().put("status","SUCCEEDED"));
        report.set("providerRecovery",json.createObjectNode().put("status","NOT_REQUIRED"));
        sent.clear();
        listener.consume(new ConsumerRecord<>("rs.cp.pp.payment-settlement",0,0,order,report.toString()));
        assertEquals(List.of(),sent);
        assertEquals("REFUNDED",get("/"+id).body().path("paymentStatus").asString());
    }

    @Test void aRequestOutsideTheRulesIsAnsweredSoThatNobodyWaits() throws Exception {
        var quote = answer("booking-quote",stay().put("adults",0));
        assertEquals("REJECTED",quote.path("status").asString());
        assertEquals("ERR_INVALID_REQUEST",quote.at("/error/errorCode").asString());
        var cancel = answer("booking-cancel",cancellation(null).put("cancelledBy","PROVIDER"));
        assertEquals("REJECTED",cancel.path("decision").asString());
        assertTrue(cancel.path("bookingId").isNull());
        assertEquals("ERR_INVALID_REQUEST",cancel.at("/error/errorCode").asString());
        assertFalse(cancel.has("paymentDecision"));
    }

    @ParameterizedTest
    @ValueSource(strings={"next year","2027-02-30T00:00:00Z","2027-01-31"})
    void aTimeThatCannotBeReadIsAnsweredToo(String time) throws Exception {
        var quote = answer("booking-quote",stay().put("membershipTier","PREMIUM").put("membershipValidUntil",time));
        assertEquals("REJECTED",quote.path("status").asString());
        assertEquals("ERR_INVALID_REQUEST",quote.at("/error/errorCode").asString());

        var paid = paidOrder();
        ((ObjectNode) paid.path("payment")).put("capturedAt",time);
        var cancel = cancellation(null);
        cancel.set("payment",paid.path("payment"));
        var refused = answer("booking-cancel",cancel);
        assertEquals("REJECTED",refused.path("decision").asString());
        assertEquals("ERR_INVALID_REQUEST",refused.at("/error/errorCode").asString());

        // The money is already captured here, so the order is not refused. It is set aside for a person to look at.
        sent.clear();
        assertThrows(Exception.class,() -> listener.consume(request("booking-create",paid)));
        assertEquals(List.of(),sent);
        assertEquals("UNKNOWN",status().path("result").asString());
    }

    @Test void aPaidOrderThatCannotBeReadIsNeverAnsweredAsRefused() {
        var paid = paidOrder().put("customerId","");
        assertThrows(Exception.class,() -> listener.consume(request("booking-create",paid)));
        assertEquals(List.of(),sent);
        assertEquals("UNKNOWN",status().path("result").asString());
    }

    @ParameterizedTest
    @CsvSource({"correlationId,","correlationId,not-an-id","idempotencyKey,","idempotencyKey,too-short","sentAt,","sentAt,today",
            "replyTo,","replyTo,rs.somebody.else"})
    void aRequestWithBadHeadersChangesNothing(String name, String value) {
        var request = request("booking-quote",stay());
        request.headers().remove(name);
        if (value!=null) request.headers().add(name,value.getBytes(StandardCharsets.UTF_8));
        assertThrows(RuntimeException.class,() -> listener.consume(request));
        assertEquals(List.of(),sent);
        assertEquals(0,db.queryForObject("SELECT count(*) FROM reservation_order WHERE order_id=?",Integer.class,order));
    }

    @Test void onlyOurCustomerPortalMayBook() {
        assertThrows(IllegalArgumentException.class,() -> listener.consume(request("booking-quote",stay().put("originSquadId","SQUAD-9"))));
        var otherKey = stay();
        order = "another-order";
        assertThrows(IllegalArgumentException.class,() -> listener.consume(request("booking-quote",otherKey)));
        assertEquals(List.of(),sent);
    }

    @Test void anOrderWhoseReplyWasLostIsNotBookedTwice() throws Exception {
        var paid = paidOrder();
        kafkaDown = true;
        assertThrows(Exception.class,() -> listener.consume(request("booking-create",paid)));
        assertEquals(1,bookings());
        kafkaDown = false;
        assertEquals("PENDING_APPROVAL",answer("booking-create",paid).path("bookingStatus").asString());
        assertEquals(1,bookings());
        assertEquals(4,PROPERTY.free.get(room()));
    }

    @Test void aMessageThatKeepsFailingIsSetAside() {
        var record = request("booking-create",stay());
        var container = mock(MessageListenerContainer.class);
        when(container.isRunning()).thenReturn(true);
        int tries = 1;
        while (tries<10 && !setAside(record,container)) tries++;
        assertEquals(4,tries);
        assertEquals("rs.cp.pp.booking-create.request.dlq",sent.getFirst().topic());
        assertEquals(order,sent.getFirst().key());
        assertEquals(record.value(),sent.getFirst().value());
        assertEquals(header(record.headers(),"correlationId"),header(sent.getFirst().headers(),"correlationId"));
    }

    @SuppressWarnings("unchecked")
    private boolean setAside(ConsumerRecord<String,String> record, MessageListenerContainer container) {
        try {
            errors.handleRemaining(new IllegalStateException("bad message"),List.of(record),mock(Consumer.class),container);
            return true;
        } catch (RuntimeException retry) {
            return false;
        }
    }

    // What is told to the Customer Portal afterwards

    /** Sends what is waiting, like the timer does, until nothing moves any more. */
    private void dispatchAll() {
        var outbox = new BookingOutbox(db,kafka,reservations,json,true);
        int before;
        do {
            before = ready();
            new TransactionTemplate(transactions).executeWithoutResult(status -> outbox.dispatch());
        } while (ready()<before);
    }

    private int ready() {
        return db.queryForObject("SELECT count(*) FROM booking_outbox WHERE delivered_at IS NULL AND try_at<=now()",Integer.class);
    }

    private void tryAgainNow() { db.update("UPDATE booking_outbox SET try_at=now() WHERE order_id=? AND delivered_at IS NULL",order); }

    private List<ProducerRecord<String,String>> told() {
        return sent.stream().filter(record -> order.equals(record.key())).toList();
    }

    @Test void theCustomerPortalHearsEveryDecisionOnceAndInOrder() {
        String id = booked();
        post("/"+id+"/approval");
        kafkaDown = true;
        dispatchAll();
        post("/"+id+"/cancellation");
        kafkaDown = false;
        // The first one waits for its next try. The second may not overtake it.
        dispatchAll();
        assertEquals(List.of(),told());

        tryAgainNow();
        dispatchAll();
        assertEquals(List.of("CONFIRMED","CANCELLED_BY_PROVIDER"),
                told().stream().map(record -> json.readTree(record.value()).path("bookingStatus").asString()).toList());
        for (var record : told()) {
            assertEquals("rs.pp.cp.booking-outcome",record.topic());
            assertEquals(json.readTree(record.value()).path("decidedAt").asString(),header(record.headers(),"occurredAt"));
            assertNotNull(header(record.headers(),"eventId"));
        }
        tryAgainNow();
        dispatchAll();
        assertEquals(2,told().size());
    }

    @Test void aRoomIsGivenBackEvenIfPropertyWasDown() {
        String id = booked();
        String allocation = "[\"SQUAD-10\",\""+order+"\"]";
        PROPERTY.down = true;
        assertEquals(200,post("/"+id+"/cancellation").status());
        dispatchAll();
        assertFalse(PROPERTY.released.contains(allocation));
        PROPERTY.down = false;
        tryAgainNow();
        dispatchAll();
        assertEquals(1,PROPERTY.released.stream().filter(allocation::equals).count());
    }
}
