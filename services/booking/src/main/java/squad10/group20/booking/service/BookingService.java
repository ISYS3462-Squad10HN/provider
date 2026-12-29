package squad10.group20.booking.service;

import squad10.group20.booking.dto.Booking.*;

public interface BookingService {
    record Confirmation(boolean submitted, View booking) {}
    View create(String authorization, DraftInput input);
    View get(String authorization, String bookingId);
    Confirmation confirm(String authorization, String bookingId, Confirm input);
}
