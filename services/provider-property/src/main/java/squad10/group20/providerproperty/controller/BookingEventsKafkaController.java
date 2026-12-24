package squad10.group20.providerproperty.controller;

import java.util.Set;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;
import squad10.group20.providerproperty.dto.BookingStatusChanged;
import squad10.group20.providerproperty.repository.CatalogueRepository;

/** Keeps the status of each room's bookings, so a room with pending ones isn't archived. */
@Component
public class BookingEventsKafkaController {
    private static final Set<String> STATUSES = Set.of("PENDING_APPROVAL", "CONFIRMED", "CANCELLED_BY_CUSTOMER",
            "CANCELLED_BY_PROVIDER", "REJECTED");
    private final CatalogueRepository catalogue;
    private final ObjectMapper json;

    public BookingEventsKafkaController(CatalogueRepository catalogue, ObjectMapper json) {
        this.catalogue = catalogue;
        this.json = json;
    }

    @KafkaListener(topics = "${property.kafka.booking-events}")
    public void changed(ConsumerRecord<String, String> record) {
        BookingStatusChanged event = json.readValue(record.value(), BookingStatusChanged.class);
        if (event == null || blank(event.bookingId()) || blank(event.roomId()) || event.revision() == null
                || event.countryCode() == null || !Set.of("JP", "KR").contains(event.countryCode())
                || event.bookingStatus() == null || !STATUSES.contains(event.bookingStatus())) {
            // Not retried into the table: it goes to the dead letter topic.
            throw new IllegalArgumentException("Invalid booking event");
        }
        catalogue.saveBookingStatus(event.countryCode(), event);
    }

    private static boolean blank(String value) { return value == null || value.isBlank(); }
}
