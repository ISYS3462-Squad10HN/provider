package squad10.group20.booking;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import squad10.group20.booking.dto.Booking.*;
import squad10.group20.booking.repository.BookingRepository;
import squad10.group20.booking.service.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class BookingServiceTest {
    @Test void changedDraftRequiresNewAcceptanceAndSentRetryKeepsSnapshot() {
        var repository = mock(BookingRepository.class);
        var gateway = mock(BookingGateway.class);
        var membership = new Membership("customer", "order", "PREMIUM", Instant.parse("2099-01-01T00:00:00Z"));
        var policy = new RoomPolicy("room", "provider", "JP-TYO", "policy", 1L, "Saver",
                BigDecimal.TEN, null, null, true, "Asia/Tokyo", new BigDecimal("1000"), "JPY");
        var edited = new RoomPolicy("room", "provider", "JP-TYO", "policy", 2L, "Saver",
                new BigDecimal("20"), null, null, true, "Asia/Tokyo", new BigDecimal("1000"), "JPY");
        when(gateway.membership(eq("Bearer test"), nullable(String.class))).thenReturn(membership);
        when(gateway.policy(eq("JP"), eq("room"), any())).thenReturn(policy, edited);
        when(repository.findOrder("customer", "order")).thenReturn(Optional.empty());
        when(repository.insert(eq("customer"), any())).thenReturn(true);
        var service = new BookingServiceImpl(repository, gateway);
        var draft = service.create("Bearer test", new DraftInput("order", "JP", "room",
                LocalDate.parse("2027-01-01"), LocalDate.parse("2027-01-03"), 1));
        assertEquals(1800, draft.totalMinor());
        when(repository.find("customer", draft.bookingId(), true)).thenReturn(Optional.of(draft));
        var rejected = service.confirm("Bearer test", draft.bookingId(), new Confirm(1, true));
        assertFalse(rejected.submitted());
        assertEquals("DISCOUNT_CHANGED", rejected.booking().notification().code());
        assertEquals(2000, rejected.booking().totalMinor());
        verify(repository, never()).enqueue(any());
        when(repository.find("customer", draft.bookingId(), true)).thenReturn(Optional.of(rejected.booking()));
        var sent = service.confirm("Bearer test", draft.bookingId(), new Confirm(2, true));
        assertTrue(sent.submitted());
        assertNull(sent.booking().discount());
        verify(repository, times(1)).enqueue(any());
        when(repository.find("customer", draft.bookingId(), true)).thenReturn(Optional.of(sent.booking()));
        assertEquals(sent.booking(), service.confirm("Bearer test", draft.bookingId(), new Confirm(2, true)).booking());
        verify(repository, times(1)).enqueue(any());
    }
}
