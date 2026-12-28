package squad10.group20.booking;

import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@Component
class BookingOutbox {
    record Event(String id,String order,String kind,String payload) {}
    private final JdbcTemplate db;
    private final KafkaTemplate<String,String> kafka;
    private final Reservations reservations;
    private final ObjectMapper json;
    private final boolean kafkaEnabled;

    BookingOutbox(JdbcTemplate db,KafkaTemplate<String,String> kafka,Reservations reservations,ObjectMapper json,
            @Value("${BOOKING_KAFKA_ENABLED:false}") boolean kafkaEnabled) {
        this.db=db;
        this.kafka=kafka;
        this.reservations=reservations;
        this.json=json;
        this.kafkaEnabled=kafkaEnabled;
    }

    @Scheduled(fixedDelay=500)
    @Transactional
    public void dispatch() {
        var ready = db.query("""
                SELECT e.* FROM booking_outbox e WHERE e.delivered_at IS NULL AND e.try_at<=now()
                AND (e.kind='INVENTORY_RELEASE' OR (? AND NOT EXISTS (
                    SELECT 1 FROM booking_outbox earlier
                    WHERE earlier.origin=e.origin AND earlier.order_id=e.order_id AND earlier.delivered_at IS NULL
                    AND earlier.kind='BOOKING_OUTCOME' AND earlier.revision<e.revision)))
                ORDER BY e.try_at,e.event_id LIMIT 1 FOR UPDATE SKIP LOCKED
                """,(rs,row)->new Event(rs.getString("event_id"),rs.getString("order_id"),rs.getString("kind"),rs.getString("payload")),
                kafkaEnabled);
        for (var event : ready) {
            try {
                if ("INVENTORY_RELEASE".equals(event.kind())) reservations.release(json.readTree(event.payload()));
                else publish(event);
                db.update("UPDATE booking_outbox SET delivered_at=now() WHERE event_id=?",event.id());
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                return;
            } catch (Exception unavailable) {
                db.update("UPDATE booking_outbox SET try_at=now()+interval '5 seconds' WHERE event_id=?",event.id());
            }
        }
    }

    private void publish(Event event) throws Exception {
        var record = new ProducerRecord<String,String>("rs.pp.cp.booking-outcome",event.order(),event.payload());
        record.headers().add("eventId",event.id().getBytes(StandardCharsets.UTF_8));
        String time = json.readTree(event.payload()).path("decidedAt").asString();
        record.headers().add("occurredAt",time.getBytes(StandardCharsets.UTF_8));
        kafka.send(record).get(5,TimeUnit.SECONDS);
    }
}
