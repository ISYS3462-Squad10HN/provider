package squad10.group20.booking.service;

import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;
import squad10.group20.booking.repository.BookingRepository;

@Service("bookingDraftOutbox")
@org.springframework.boot.autoconfigure.condition.ConditionalOnProperty(name="booking.drafts-enabled", havingValue="true")
public class BookingOutbox {
    private final BookingRepository repository;
    private final KafkaTemplate<String, String> kafka;
    private final ObjectMapper json;
    private final String topic;

    public BookingOutbox(BookingRepository repository, KafkaTemplate<String, String> kafka, ObjectMapper json,
            @Value("${booking.submission-topic}") String topic) {
        this.repository = repository;
        this.kafka = kafka;
        this.json = json;
        this.topic = topic;
    }

    @Scheduled(fixedDelayString = "${booking.outbox-delay:1000}")
    @Transactional
    public void publish() throws Exception {
        var next = repository.nextMessage();
        if (next.isEmpty()) return;
        var submission = next.get();
        String id = submission.booking().bookingId();
        var record = new org.apache.kafka.clients.producer.ProducerRecord<String, String>(topic, id, json.writeValueAsString(submission));
        record.headers().add("idempotencyKey", id.getBytes(StandardCharsets.UTF_8));
        try {
            kafka.send(record).get(10, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw e;
        }
        repository.published(id);
    }
}
