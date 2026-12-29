package squad10.group20.providerproperty.service;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Service
@ConditionalOnProperty(name = "property.pms.enabled", havingValue = "true")
public class PmsRatings {
    public record Summary(String providerId, String partnerSquadCode, Double overallAverage, int reviewCount, Instant asOf) {}
    public record MissingSource(String providerId, String partnerSquadCode) {}
    public record Ratings(List<Summary> summaries, List<MissingSource> missingSources) {}
    private record Pending(List<String> providerIds, CompletableFuture<Ratings> reply) {}

    private final Map<UUID, Pending> pending = new ConcurrentHashMap<>();
    private final PmsExchange exchange;
    private final ObjectMapper json;
    private final String requestTopic;
    private final String responseTopic;

    public PmsRatings(PmsExchange exchange, ObjectMapper json,
            @Value("${property.pms.rating-request}") String requestTopic,
            @Value("${property.pms.rating-response}") String responseTopic) {
        this.exchange = exchange;
        this.json = json;
        this.requestTopic = requestTopic;
        this.responseTopic = responseTopic;
    }

    public Ratings lookup(List<String> providerIds) {
        if (providerIds.isEmpty() || providerIds.size() > 100
                || providerIds.stream().anyMatch(id -> id == null || id.isBlank())
                || providerIds.stream().distinct().count() != providerIds.size()) {
            throw new CatalogueException(CatalogueException.Kind.INVALID, "Provide one to 100 unique provider IDs.");
        }
        providerIds.forEach(exchange::activeUntil);
        if (requestTopic.isBlank() || responseTopic.isBlank()) throw unavailable();
        UUID correlation = UUID.randomUUID();
        var body = json.createObjectNode();
        providerIds.forEach(body.putArray("providerIds")::add);
        var reply = new CompletableFuture<Ratings>();
        pending.put(correlation, new Pending(List.copyOf(providerIds), reply));
        try {
            for (int attempt = 1; attempt <= 3; attempt++) {
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
                try {
                    if (!reply.isDone()) exchange.send(requestTopic, responseTopic, correlation.toString(), correlation, attempt, body);
                    return reply.get(Math.max(0, deadline - System.nanoTime()), TimeUnit.NANOSECONDS);
                } catch (TimeoutException | ExecutionException exception) {
                    if (reply.isCompletedExceptionally()) throw unavailable();
                } catch (org.springframework.kafka.KafkaException exception) {
                    if (reply.isCompletedExceptionally()) throw unavailable();
                }
            }
            throw unavailable();
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw unavailable();
        } finally {
            pending.remove(correlation);
        }
    }

    @KafkaListener(
            topics = "#{'${property.pms.rating-response}'.isBlank() ? 'pms.rating.disabled' : '${property.pms.rating-response}'}",
            autoStartup = "#{!'${property.pms.rating-response}'.isBlank()}",
            groupId = "#{'${spring.kafka.consumer.group-id}-pms-ratings-' + T(java.util.UUID).randomUUID()}",
            properties = "auto.offset.reset=latest")
    public void receive(ConsumerRecord<String, String> record) {
        Pending request = null;
        try {
            JsonNode envelope = exchange.response(record.topic(), record.value());
            request = pending.get(UUID.fromString(envelope.path("correlationId").asText()));
            if (request == null) return;
            JsonNode payload = envelope.path("payload");
            if (!payload.path("summaries").isArray() || !payload.path("missingSources").isArray()) throw unavailable();
            Ratings ratings = json.treeToValue(payload, Ratings.class);
            List<String> ids = request.providerIds();
            if (ratings.summaries().stream().anyMatch(s -> s == null || !ids.contains(s.providerId())
                    || s.partnerSquadCode() == null || s.partnerSquadCode().isBlank() || s.asOf() == null || s.reviewCount() < 0
                    || (s.reviewCount() > 0 && (s.overallAverage() == null || !Double.isFinite(s.overallAverage())
                        || s.overallAverage() < 0 || s.overallAverage() > 5)))
                    || ratings.missingSources().stream().anyMatch(s -> s == null || !ids.contains(s.providerId())
                        || s.partnerSquadCode() == null || s.partnerSquadCode().isBlank())) throw unavailable();
            request.reply().complete(ratings);
        } catch (RuntimeException exception) {
            if (request != null) request.reply().completeExceptionally(unavailable());
        }
    }

    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Partner ratings are unavailable.");
    }
}
