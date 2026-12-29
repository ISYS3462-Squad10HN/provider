package squad10.group20.booking.repository;

import java.util.Optional;
import squad10.group20.booking.dto.Booking.*;

public interface BookingRepository {
    Optional<View> find(String customerId, String bookingId, boolean lock);
    Optional<View> findOrder(String customerId, String orderId);
    boolean insert(String customerId, View view);
    void update(String customerId, View view);
    void enqueue(Submission submission);
    Optional<Submission> nextMessage();
    void published(String bookingId);
}
