package squad10.group20.providerproperty.config;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class KafkaConfigurationTest {
    @Test void routesUsingConfiguredRequestTopics() {
        assertEquals("search-errors", KafkaConfiguration.deadLetterTopic(
                "search-in", "search-in", "rooms-in", "search-errors", "rooms-errors"));
        assertEquals("rooms-errors", KafkaConfiguration.deadLetterTopic(
                "rooms-in", "search-in", "rooms-in", "search-errors", "rooms-errors"));
        assertThrows(IllegalArgumentException.class, () -> KafkaConfiguration.deadLetterTopic(
                "unknown", "search-in", "rooms-in", "search-errors", "rooms-errors"));
    }
}
