package squad10.group20.providerproperty.config;

import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import org.apache.kafka.clients.consumer.Consumer;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.junit.jupiter.api.Test;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.MessageListenerContainer;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class KafkaConfigurationTest {
    @Test void routesUsingConfiguredRequestTopics() {
        var topics = Map.of("search-in", "search-errors", "rooms-in", "rooms-errors", "bookings-in", "bookings-errors");
        assertEquals("search-errors", KafkaConfiguration.deadLetterTopic("search-in", topics));
        assertEquals("rooms-errors", KafkaConfiguration.deadLetterTopic("rooms-in", topics));
        assertEquals("bookings-errors", KafkaConfiguration.deadLetterTopic("bookings-in", topics));
        assertThrows(IllegalArgumentException.class, () -> KafkaConfiguration.deadLetterTopic("unknown", topics));
    }

    /** A message that keeps failing is tried four times, then set aside. It never blocks the ones behind it. */
    @SuppressWarnings("unchecked")
    @Test void aFailingMessageIsSetAsideAfterAFewTries() {
        KafkaTemplate<String, String> kafka = mock(KafkaTemplate.class);
        when(kafka.send(any(ProducerRecord.class))).thenReturn(CompletableFuture.completedFuture(null));
        var handler = new KafkaConfiguration().propertyErrorHandler(kafka, "search-in", "rooms-in", "bookings-in",
                "search-errors", "rooms-errors", "bookings-errors");
        var record = new ConsumerRecord<String, String>("rooms-in", 0, 7, "key", "value");
        record.headers().add("correlationId", new byte[] {1});
        var container = mock(MessageListenerContainer.class);
        when(container.isRunning()).thenReturn(true);
        int tries = 1;
        while (tries < 10 && !recovered(handler, record, container)) tries++;
        assertEquals(4, tries);
        var sent = org.mockito.ArgumentCaptor.forClass(ProducerRecord.class);
        verify(kafka).send(sent.capture());
        assertEquals("rooms-errors", sent.getValue().topic());
        assertEquals("value", sent.getValue().value());
        assertNotNull(sent.getValue().headers().lastHeader("correlationId"));
    }

    private static boolean recovered(org.springframework.kafka.listener.DefaultErrorHandler handler,
            ConsumerRecord<String, String> record, MessageListenerContainer container) {
        try {
            handler.handleRemaining(new IllegalStateException("bad message"), List.of(record), mock(Consumer.class), container);
            return true;
        } catch (RuntimeException retry) {
            return false;
        }
    }
}
