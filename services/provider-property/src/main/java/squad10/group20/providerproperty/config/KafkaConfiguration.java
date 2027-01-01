package squad10.group20.providerproperty.config;

import org.apache.kafka.clients.producer.ProducerRecord;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.util.backoff.FixedBackOff;

@Configuration
public class KafkaConfiguration {
    @Bean
    DefaultErrorHandler propertyErrorHandler(KafkaTemplate<String, String> kafka,
            @Value("${property.kafka.search-request}") String searchRequest,
            @Value("${property.kafka.rooms-request}") String roomsRequest,
            @Value("${property.kafka.search-dlq}") String searchDlq,
            @Value("${property.kafka.rooms-dlq}") String roomsDlq,
            @Value("${PROPERTY_EVENTS_DLQ:rs.cp.pp.event-suggestion.request.dlq}") String eventsDlq) {
        var handler = new DefaultErrorHandler((record, exception) -> {
            String topic = "rs.cp.pp.event-suggestion.request".equals(record.topic()) ? eventsDlq
                    : deadLetterTopic(record.topic(), searchRequest, roomsRequest, searchDlq, roomsDlq);
            var dead = new ProducerRecord<String, String>(topic, (String) record.key(), (String) record.value());
            record.headers().forEach(h -> dead.headers().add(h));
            try {
                kafka.send(dead).get(5, java.util.concurrent.TimeUnit.SECONDS);
            } catch (Exception failure) {
                throw new IllegalStateException("Dead letter publication failed", failure);
            }
        }, new FixedBackOff(200, 3));
        return handler;
    }

    static String deadLetterTopic(String topic, String searchRequest, String roomsRequest,
            String searchDlq, String roomsDlq) {
        if (topic.equals(searchRequest)) return searchDlq;
        if (topic.equals(roomsRequest)) return roomsDlq;
        throw new IllegalArgumentException("Unknown request topic: " + topic);
    }
}
