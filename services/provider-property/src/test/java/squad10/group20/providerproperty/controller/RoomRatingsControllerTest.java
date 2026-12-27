package squad10.group20.providerproperty.controller;

import java.util.List;
import java.util.concurrent.CompletableFuture;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.junit.jupiter.api.Test;
import org.springframework.kafka.core.KafkaTemplate;
import tools.jackson.databind.ObjectMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class RoomRatingsControllerTest {
    @Test void rejectsAnotherProvidersCommentScopeBeforeSendingAnything() {
        KafkaTemplate<String,String> kafka = mock(KafkaTemplate.class);
        var controller = new RoomRatingsController(kafka, new ObjectMapper());
        var owner = new squad10.group20.providerproperty.config.ProviderAccess.Provider(
                java.util.UUID.randomUUID().toString(), "Example", "PROVIDER_RECEPTIONIST", "HOTEL", null);
        var error = assertThrows(org.springframework.web.server.ResponseStatusException.class,
                () -> controller.comments(java.util.UUID.randomUUID(), null, owner));
        assertEquals(403, error.getStatusCode().value());
        verifyNoInteractions(kafka);
    }

    @Test void retriesTheLogicalReadAndAcceptsTheMatchingReply() {
        KafkaTemplate<String,String> kafka = mock(KafkaTemplate.class);
        var controller = new RoomRatingsController(kafka, new ObjectMapper());
        var ids = new java.util.ArrayList<String>();
        when(kafka.send(any(ProducerRecord.class))).thenAnswer(call -> {
            ProducerRecord<String,String> request = call.getArgument(0);
            var correlation = request.headers().lastHeader("correlationId");
            ids.add(new String(correlation.value(), java.nio.charset.StandardCharsets.UTF_8));
            String body = ids.size() == 1 ? "{\"status\":\"FAILURE\"}" :
                    "{\"status\":\"SUCCESS\",\"providers\":[{\"providerId\":\"a\",\"overallRating\":4.5,\"overallRatingCount\":2}]}";
            var reply = new ConsumerRecord<>(RoomRatingsController.REPLY, 0, 0, "a", body);
            reply.headers().add(correlation);
            controller.receive(reply);
            return CompletableFuture.completedFuture(null);
        });
        assertEquals(4.5, controller.ratings(List.of("a")).getFirst().overallRating());
        assertEquals(2, ids.size());
        assertEquals(ids.getFirst(), ids.getLast());
    }
}
