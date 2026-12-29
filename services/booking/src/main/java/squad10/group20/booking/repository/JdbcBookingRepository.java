package squad10.group20.booking.repository;

import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.ObjectMapper;
import squad10.group20.booking.dto.Booking.*;

@Repository
public class JdbcBookingRepository implements BookingRepository {
    private final JdbcTemplate db;
    private final ObjectMapper json;

    public JdbcBookingRepository(JdbcTemplate db, ObjectMapper json) {
        this.db = db;
        this.json = json;
    }

    public Optional<View> find(String customerId, String bookingId, boolean lock) {
        return db.query("SELECT payload FROM booking_draft WHERE customer_id=? AND booking_id=?" + (lock ? " FOR UPDATE" : ""),
                (rs, row) -> json.readValue(rs.getString(1), View.class), customerId, bookingId).stream().findFirst();
    }

    public Optional<View> findOrder(String customerId, String orderId) {
        return db.query("SELECT payload FROM booking_draft WHERE customer_id=? AND order_id=?",
                (rs, row) -> json.readValue(rs.getString(1), View.class), customerId, orderId).stream().findFirst();
    }

    public boolean insert(String customerId, View view) {
        return db.update("""
                INSERT INTO booking_draft(booking_id,customer_id,order_id,payload) VALUES (?,?,?,?)
                ON CONFLICT (customer_id,order_id) DO NOTHING
                """, view.bookingId(), customerId, view.orderId(), json.writeValueAsString(view)) == 1;
    }

    public void update(String customerId, View view) {
        if (db.update("UPDATE booking_draft SET payload=? WHERE customer_id=? AND booking_id=?",
                json.writeValueAsString(view), customerId, view.bookingId()) != 1)
            throw new IllegalStateException("Booking disappeared.");
    }

    public void enqueue(Submission submission) {
        db.update("INSERT INTO booking_draft_outbox(booking_id,payload) VALUES (?,?)",
                submission.booking().bookingId(), json.writeValueAsString(submission));
    }

    public Optional<Submission> nextMessage() {
        return db.query("""
                SELECT payload FROM booking_draft_outbox WHERE NOT published ORDER BY booking_id
                FOR UPDATE SKIP LOCKED LIMIT 1
                """, (rs, row) -> json.readValue(rs.getString(1), Submission.class)).stream().findFirst();
    }

    public void published(String bookingId) {
        db.update("UPDATE booking_draft_outbox SET published=true WHERE booking_id=?", bookingId);
    }
}
