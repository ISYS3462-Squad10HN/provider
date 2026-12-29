package squad10.group20.booking;

import java.util.concurrent.TimeUnit;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.util.backoff.FixedBackOff;

@Configuration
class BookingKafkaConfiguration {
    @Bean
    DefaultErrorHandler bookingErrors(KafkaTemplate<String,String> kafka) {
        return new DefaultErrorHandler((record, exception) -> {
            var dead = new ProducerRecord<String,String>(record.topic()+".dlq",(String)record.key(),(String)record.value());
            record.headers().forEach(dead.headers()::add);
            try {
                kafka.send(dead).get(5,TimeUnit.SECONDS);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("Dead letter publication interrupted",interrupted);
            } catch (Exception unavailable) {
                throw new IllegalStateException("Dead letter publication failed",unavailable);
            }
        }, new FixedBackOff(500,3));
    }
}
