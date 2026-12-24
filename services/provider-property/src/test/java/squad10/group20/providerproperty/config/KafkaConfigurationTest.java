package squad10.group20.providerproperty.config;

import java.util.Map;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class KafkaConfigurationTest {
    @Test void routesUsingConfiguredRequestTopics() {
        var topics = Map.of("search-in", "search-errors", "rooms-in", "rooms-errors", "bookings-in", "bookings-errors");
        assertEquals("search-errors", KafkaConfiguration.deadLetterTopic("search-in", topics));
        assertEquals("rooms-errors", KafkaConfiguration.deadLetterTopic("rooms-in", topics));
        assertEquals("bookings-errors", KafkaConfiguration.deadLetterTopic("bookings-in", topics));
        assertThrows(IllegalArgumentException.class, () -> KafkaConfiguration.deadLetterTopic("unknown", topics));
    }
}
