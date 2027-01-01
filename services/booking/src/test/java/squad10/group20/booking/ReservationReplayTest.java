package squad10.group20.booking;

import java.sql.ResultSet;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class ReservationReplayTest {
    private final JdbcTemplate db = mock(JdbcTemplate.class);
    private final ObjectMapper json = new ObjectMapper();
    private final Reservations reservations = new Reservations(db, json, "http://localhost:8082", "test");

    @Test void anAcceptedReservationOnlyReplaysWithItsOriginalQuoteAndStay() {
        Instant captured = Instant.now().minusSeconds(1);
        var stay = new Reservations.Stay("hotel", "room", LocalDate.parse("2030-01-01"), LocalDate.parse("2030-01-02"), 1);
        var terms = new Reservations.Terms(stay, 2, 0, "STANDARD", null);
        var quote = new Reservations.Quote("quote", terms, null, 1000, 0, null, captured.plusSeconds(60), captured.minusSeconds(60));
        var payment = new Reservations.Payment("payment", "CAPTURED", 1000, "USD", "capture", captured);
        stubCurrent(new Reservations.Current(quote, payment, "booking", "guest", "PENDING_APPROVAL", 1, null, null));
        var request = json.createObjectNode().put("originSquadId", "SQUAD-10").put("orderId", "order")
                .put("quoteId", "quote").put("customerId", "guest").put("providerId", "hotel").put("roomId", "room")
                .put("checkInDate", "2030-01-01").put("checkOutDate", "2030-01-02").put("roomQuantity", 1)
                .put("adults", 2).put("children", 0).put("membershipTier", "STANDARD");
        request.set("payment", json.valueToTree(payment));

        assertEquals("booking", reservations.create(request).get("bookingId"));
        assertEquals(409, assertThrows(ResponseStatusException.class,
                () -> reservations.create(request.deepCopy().put("roomId", "another-room"))).getStatusCode().value());
        assertEquals(409, assertThrows(ResponseStatusException.class,
                () -> reservations.create(request.deepCopy().put("quoteId", "another-quote"))).getStatusCode().value());
        verify(db, never()).update(contains("SET payment"), any(Object[].class));
    }

    @Test void theSameSettlementRevisionCannotChangeTheRecordedOutcome() throws Exception {
        stubCurrent(new Reservations.Current(null, null, "booking", "guest", "CONFIRMED", 2, null, null));
        var request = json.createObjectNode().put("originSquadId", "SQUAD-10").put("orderId", "order")
                .put("bookingId", "booking").put("action", "RELEASE").put("paymentActionId", "release")
                .put("amountMinor", 1000).put("currency", "USD").put("settlementRevision", 2);
        request.putObject("releaseResult").put("status", "SUCCEEDED");
        var row = mock(ResultSet.class);
        when(row.getLong(1)).thenReturn(2L);
        when(row.getString(2)).thenReturn(request.toString());
        when(row.getBoolean(3)).thenReturn(true, false);
        doAnswer(call -> List.of(call.<RowMapper<?>>getArgument(1).mapRow(row, 0))).when(db)
                .query(contains("FROM booking_payment_action"), any(RowMapper.class), any(Object[].class));

        reservations.settlement(request);
        var conflict = request.deepCopy();
        conflict.putObject("releaseResult").put("status", "FAILED");
        assertEquals(409, assertThrows(ResponseStatusException.class,
                () -> reservations.settlement(conflict)).getStatusCode().value());
        verify(db, never()).update(anyString(), any(Object[].class));
    }

    @Test void kafkaRejectsTruncatedCorrelationBeforeReadingTheReservation() {
        var service = mock(Reservations.class);
        var consumer = new ReservationKafka(service, mock(KafkaTemplate.class), json, "SQUAD-10");
        var request = new ConsumerRecord<>("rs.cp.pp.booking-status.request", 0, 0, "order",
                "{\"originSquadId\":\"SQUAD-10\",\"orderId\":\"order\"}");
        request.headers().add("correlationId", "1-1-1-1-1".getBytes(java.nio.charset.StandardCharsets.UTF_8));

        var error = assertThrows(IllegalArgumentException.class, () -> consumer.consume(request));
        assertEquals("Invalid correlation ID.", error.getMessage());
        verifyNoInteractions(service);
    }

    private void stubCurrent(Reservations.Current current) {
        doReturn(List.of(current)).when(db).query(contains("FROM reservation_order"), any(RowMapper.class), any(Object[].class));
    }
}
