package squad10.group20.booking.service;

import java.time.Instant;
import squad10.group20.booking.dto.Booking.*;

public interface BookingGateway {
    Membership membership(String authorization, String orderId);
    RoomPolicy policy(String country, String roomId, Instant at);
}
