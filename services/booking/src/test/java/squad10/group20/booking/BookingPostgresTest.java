package squad10.group20.booking;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import squad10.group20.booking.dto.Booking.*;
import squad10.group20.booking.service.BookingGateway;
import squad10.group20.booking.service.BookingService;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = {"BOOKING_ACCOUNT_URL=http://localhost:8081", "BOOKING_INTERNAL_KEY=draft-test-key",
        "BOOKING_DRAFTS_ENABLED=true", "booking.outbox-delay=86400000"})
@EnabledIfEnvironmentVariable(named = "BOOKING_TEST_JDBC_URL", matches = ".+")
class BookingPostgresTest {
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry properties) {
        String url = System.getenv("BOOKING_TEST_JDBC_URL");
        String schema = "legacy_" + UUID.randomUUID().toString().replace("-", "");
        var source = new org.springframework.jdbc.datasource.DriverManagerDataSource(url, "booking", "booking_test");
        new JdbcTemplate(source).execute("CREATE SCHEMA " + schema);
        String scoped = url + (url.contains("?") ? "&" : "?") + "currentSchema=" + schema;
        var legacy = new JdbcTemplate(new org.springframework.jdbc.datasource.DriverManagerDataSource(scoped, "booking", "booking_test"));
        legacy.execute("""
                CREATE TABLE booking_draft(booking_id varchar(64) PRIMARY KEY, customer_id varchar(128) NOT NULL,
                    order_id varchar(64) NOT NULL, payload text NOT NULL, UNIQUE(customer_id,order_id))
                """);
        legacy.execute("""
                CREATE TABLE booking_outbox(booking_id varchar(64) PRIMARY KEY REFERENCES booking_draft(booking_id),
                    payload text NOT NULL, published boolean NOT NULL DEFAULT false)
                """);
        legacy.update("INSERT INTO booking_draft VALUES ('legacy','customer','order','{}')");
        legacy.update("INSERT INTO booking_outbox VALUES ('legacy','{}',true)");
        properties.add("spring.datasource.url", () -> scoped);
        properties.add("spring.datasource.username", () -> "booking");
        properties.add("spring.datasource.password", () -> "booking_test");
    }

    @TestConfiguration
    static class Dependencies {
        @Bean @Primary FakeGateway fakeGateway() { return new FakeGateway(); }
    }

    static class FakeGateway implements BookingGateway {
        volatile RoomPolicy policy;
        volatile Instant membershipUntil;
        public Membership membership(String authorization, String orderId) {
            return new Membership("customer", orderId, "PREMIUM", membershipUntil);
        }
        public RoomPolicy policy(String country, String roomId, Instant at) { return policy; }
    }

    @Autowired BookingService bookings;
    @Autowired FakeGateway gateway;
    @Autowired JdbcTemplate db;
    @Autowired tools.jackson.databind.ObjectMapper json;

    @Test void startupMigratesLegacyOutboxAndPreservesItsRows() {
        assertEquals("{}", db.queryForObject("SELECT payload FROM booking_draft_outbox WHERE booking_id='legacy'", String.class));
        assertEquals(true, db.queryForObject("SELECT published FROM booking_draft_outbox WHERE booking_id='legacy'", Boolean.class));
        assertEquals(0, db.queryForObject("SELECT count(event_id) FROM booking_outbox", Integer.class));
    }

    private RoomPolicy policy(long revision, boolean active, LocalDate end) {
        return new RoomPolicy("room", "provider", "JP-TYO", "policy", revision, "Saver",
                BigDecimal.TEN, null, end, active, "Asia/Tokyo", new BigDecimal("12000"), "JPY");
    }

    @Test void draftChangesAndCancellationPreserveSentSnapshot() {
        gateway.membershipUntil = Instant.now().plusSeconds(3600);
        gateway.policy = policy(1, true, null);
        String order = UUID.randomUUID().toString();
        var input = new DraftInput(order, "JP", "room", LocalDate.now().plusDays(1), LocalDate.now().plusDays(3), 1);
        var draft = bookings.create("Bearer test", input);
        assertEquals(21600, draft.totalMinor());
        assertEquals(draft.bookingId(), bookings.create("Bearer test", input).bookingId());

        gateway.policy = policy(2, true, null);
        var rejected = bookings.confirm("Bearer test", draft.bookingId(), new Confirm(1, true));
        assertFalse(rejected.submitted());
        assertEquals("DISCOUNT_CHANGED", rejected.booking().notification().code());
        assertEquals(24000, rejected.booking().totalMinor());

        var second = bookings.create("Bearer test", new DraftInput(UUID.randomUUID().toString(), "JP", "room",
                input.checkIn(), input.checkOut(), 1));
        var sent = bookings.confirm("Bearer test", second.bookingId(), new Confirm(1, true));
        assertTrue(sent.submitted());
        var pending = bookings.create("Bearer test", new DraftInput(UUID.randomUUID().toString(), "JP", "room",
                input.checkIn(), input.checkOut(), 1));
        gateway.policy = policy(3, false, null);
        var cancelled = bookings.get("Bearer test", pending.bookingId());
        assertNull(cancelled.discount());
        assertEquals("DISCOUNT_CANCELLED", cancelled.notification().code());
        var sentAgain = bookings.confirm("Bearer test", second.bookingId(), new Confirm(1, true));
        assertEquals(sent.booking(), sentAgain.booking());
        assertEquals(21600, sentAgain.booking().totalMinor());
        assertEquals(1, db.queryForObject("SELECT count(*) FROM booking_draft_outbox WHERE booking_id=?", Integer.class, second.bookingId()));
    }

    @Test void confirmationRecordsTheCurrentMembershipExpiryInTheOutbox() {
        gateway.membershipUntil = Instant.now().plusSeconds(3600);
        gateway.policy = policy(1, true, null);
        var input = new DraftInput(UUID.randomUUID().toString(), "JP", "room",
                LocalDate.now().plusDays(1), LocalDate.now().plusDays(2), 1);
        var draft = bookings.create("Bearer test", input);

        var renewedExpiry = gateway.membershipUntil.plusSeconds(3600);
        gateway.membershipUntil = renewedExpiry;
        var confirmation = bookings.confirm("Bearer test", draft.bookingId(), new Confirm(draft.version(), true));
        assertTrue(confirmation.submitted());
        assertEquals(draft.totalMinor(), confirmation.booking().totalMinor());
        assertEquals(renewedExpiry, confirmation.booking().discount().membershipValidUntil());
        var payload = db.queryForObject("SELECT payload FROM booking_draft_outbox WHERE booking_id=?",
                String.class, draft.bookingId());
        assertEquals(renewedExpiry, json.readValue(payload, Submission.class).booking().discount().membershipValidUntil());

        gateway.membershipUntil = Instant.now().minusSeconds(1);
        assertEquals(confirmation.booking(),
                bookings.confirm("Bearer test", draft.bookingId(), new Confirm(draft.version(), true)).booking());
        assertEquals(1, db.queryForObject("SELECT count(*) FROM booking_draft_outbox WHERE booking_id=?",
                Integer.class, draft.bookingId()));
    }

    @Test void expiredPolicyAndMembershipRemoveDraftDiscount() {
        gateway.membershipUntil = Instant.now().plusSeconds(3600);
        gateway.policy = policy(1, true, null);
        var input = new DraftInput(UUID.randomUUID().toString(), "JP", "room",
                LocalDate.now().plusDays(1), LocalDate.now().plusDays(2), 1);
        var draft = bookings.create("Bearer test", input);
        gateway.policy = policy(1, true, LocalDate.now(java.time.ZoneId.of("Asia/Tokyo")).minusDays(1));
        assertEquals("DISCOUNT_EXPIRED", bookings.get("Bearer test", draft.bookingId()).notification().code());
        gateway.policy = policy(1, true, null);
        var another = bookings.create("Bearer test", new DraftInput(UUID.randomUUID().toString(), "JP", "room",
                input.checkIn(), input.checkOut(), 1));
        gateway.membershipUntil = Instant.now().minusSeconds(1);
        assertEquals("DISCOUNT_MEMBERSHIP_EXPIRED", bookings.get("Bearer test", another.bookingId()).notification().code());
    }
}
