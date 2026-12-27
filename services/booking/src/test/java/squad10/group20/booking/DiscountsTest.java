package squad10.group20.booking;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import squad10.group20.booking.dto.Booking.*;
import squad10.group20.booking.service.Discounts;
import static org.junit.jupiter.api.Assertions.*;

class DiscountsTest {
    private final Instant end = Instant.parse("2026-12-31T14:59:59Z");
    private final Membership premium = new Membership("customer", "order", "PREMIUM", Instant.parse("2027-02-01T00:00:00Z"));
    private RoomPolicy policy(long revision, boolean active) {
        return new RoomPolicy("room", "provider", "JP-TYO", "policy", revision, "Saver", new BigDecimal("12.5"),
                LocalDate.parse("2026-12-01"), LocalDate.parse("2026-12-31"), active, "Asia/Tokyo",
                new BigDecimal("1000"), "JPY");
    }

    @Test void inclusiveLocalDatesAndMembership() {
        var discount = Discounts.apply(1004, policy(1, true), premium, end);
        assertNotNull(discount);
        assertEquals(126, discount.amountMinor());
        assertNull(Discounts.apply(1004, policy(1, true), premium, end.plusSeconds(1)));
        assertNull(Discounts.apply(1004, policy(1, true), new Membership("customer", "order", "STANDARD", null), end));
        assertNull(Discounts.apply(1004, policy(1, true), new Membership("customer", "order", "PREMIUM", end), end));
        assertEquals("DISCOUNT_EXPIRED", Discounts.invalidReason(discount, policy(1, true), premium, end.plusSeconds(1)));
    }

    @Test void editsAndCancellationRemovePreviousDiscount() {
        var discount = Discounts.apply(1000, policy(1, true), premium, end);
        assertEquals("DISCOUNT_CHANGED", Discounts.invalidReason(discount, policy(2, true), premium, end));
        assertEquals("DISCOUNT_CANCELLED", Discounts.invalidReason(discount, policy(2, false), premium, end));
        assertEquals("DISCOUNT_MEMBERSHIP_EXPIRED", Discounts.invalidReason(discount, policy(1, true),
                new Membership("customer", "order", "STANDARD", null), end));
        assertTrue(Discounts.notification("DISCOUNT_CHANGED").message().contains("removed"));
    }

    @Test void roundsHalfUpAndRejectsInvalidPercentages() {
        assertEquals(1, Discounts.amount(1, new BigDecimal("50")));
        assertEquals(125, Discounts.amount(1000, new BigDecimal("12.5")));
        assertThrows(IllegalArgumentException.class, () -> Discounts.amount(100, new BigDecimal("101")));
    }
}
