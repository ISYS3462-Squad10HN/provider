package squad10.group20.providerproperty.controller;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.TopicPartition;
import org.springframework.http.HttpStatus;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.ConsumerSeekAware;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

@RestController
public class RoomRatingsController implements ConsumerSeekAware {
    static final String REQUEST = "rs.pp.cp.rating-statistics.request";
    static final String REPLY = "rs.cp.pp.rating-statistics.reply";
    private static final Set<String> CATEGORIES = Set.of("SERVICE", "FRIENDLINESS", "ROOM");
    private static final Set<String> STAR_GROUPS = Set.of("1_2_STARS", "3_STARS", "4_5_STARS");
    @JsonIgnoreProperties(ignoreUnknown=true)
    public record PresetOption(String starGroup, String optionCode, String label, int selectionCount,
                               BigDecimal percentage) {}
    @JsonIgnoreProperties(ignoreUnknown=true)
    public record Category(String category, Double averageScore, Integer ratingCount, List<PresetOption> presetOptions) {}
    @JsonIgnoreProperties(ignoreUnknown=true)
    public record Stats(String providerId, @JsonProperty(required=true) Double overallRating,
                        @JsonProperty(required=true) int overallRatingCount, List<Category> subcategories) {}
    @JsonIgnoreProperties(ignoreUnknown=true)
    record Reply(String status, List<Stats> providers) {}
    static final String COMMENTS_REQUEST = "rs.pp.cp.public-reviews.request";
    static final String COMMENTS_REPLY = "rs.cp.pp.public-reviews.reply";
    @JsonIgnoreProperties(ignoreUnknown=true)
    public record Comment(String comment, String createdAt) {}
    @JsonIgnoreProperties(ignoreUnknown=true)
    public record CommentPage(String status, List<Comment> items, String nextCursor) {}
    record Pending(String key, String topic, CompletableFuture<String> reply) {}
    private final ConcurrentMap<String,Pending> pending = new ConcurrentHashMap<>();
    private final Set<TopicPartition> assigned = ConcurrentHashMap.newKeySet();
    private final KafkaTemplate<String,String> kafka;
    private final ObjectMapper json;

    public RoomRatingsController(KafkaTemplate<String,String> kafka, ObjectMapper json) {
        this.kafka = kafka;
        this.json = json;
    }

    @GetMapping("/api/search/ratings")
    public List<Stats> ratings(@RequestParam List<String> providerIds) {
        if (providerIds.isEmpty() || providerIds.size() > 50 || providerIds.stream().distinct().count() != providerIds.size()
                || providerIds.stream().anyMatch(id -> id.isBlank() || id.length() > 64))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid provider IDs.");
        return exchange(REQUEST, REPLY, providerIds.getFirst(), Map.of("providerIds", providerIds), raw -> {
            var reply = json.readValue(raw, Reply.class);
            if (reply == null || !"SUCCESS".equals(reply.status()) || reply.providers() == null
                    || reply.providers().size() != providerIds.size()
                    || reply.providers().stream().anyMatch(stats -> stats == null
                            || !validScore(stats.overallRating(), stats.overallRatingCount())
                            || stats.subcategories() == null
                            || stats.subcategories().stream().anyMatch(category -> !validCategory(category))
                            || stats.subcategories().stream().map(Category::category).distinct().count() != stats.subcategories().size())
                    || !reply.providers().stream().map(Stats::providerId).collect(java.util.stream.Collectors.toSet())
                            .equals(Set.copyOf(providerIds))) return null;
            return reply.providers();
        });
    }

    private static boolean validScore(Double average, int count) {
        return count == 0 ? average == null : count > 0 && average != null && average >= 1 && average <= 5;
    }

    private static boolean validCategory(Category category) {
        return category != null && category.category() != null && CATEGORIES.contains(category.category())
                && category.ratingCount() != null && validScore(category.averageScore(), category.ratingCount())
                && category.presetOptions() != null && category.presetOptions().stream().allMatch(option ->
                        option != null && option.starGroup() != null && STAR_GROUPS.contains(option.starGroup())
                        && option.label() != null && !option.label().isBlank()
                        && option.selectionCount() >= 0 && option.selectionCount() <= category.ratingCount()
                        && option.percentage() != null && option.percentage().signum() >= 0
                        && option.percentage().compareTo(BigDecimal.valueOf(100)) <= 0);
    }

    @GetMapping("/api/search/providers/{id}/comments")
    public CommentPage comments(@PathVariable UUID id, @RequestParam(required=false) String cursor,
            @RequestAttribute("catalogueProvider") squad10.group20.providerproperty.config.ProviderAccess.Provider owner) {
        if (!id.toString().equalsIgnoreCase(owner.id()))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Review scope is restricted to the signed-in provider.");
        if (cursor != null && cursor.isBlank()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Empty cursor.");
        Map<String,Object> body = new HashMap<>();
        body.put("providerId", owner.id());
        body.put("limit", 10);
        if (cursor != null) body.put("cursor", cursor);
        return exchange(COMMENTS_REQUEST, COMMENTS_REPLY, owner.id(), body, raw -> {
            var page = json.readValue(raw, CommentPage.class);
            if (page == null) return null;
            if ("FORBIDDEN".equals(page.status())) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Review scope is restricted to the signed-in provider.");
            if ("INVALID_CURSOR".equals(page.status())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid review cursor.");
            if (!"OK".equals(page.status()) || page.items() == null || page.items().size() > 10
                    || page.items().stream().anyMatch(Objects::isNull)) return null;
            return page;
        });
    }

    private <T> T exchange(String topic, String replyTopic, String key, Object body,
            java.util.function.Function<String,T> decode) {
        String correlation = UUID.randomUUID().toString();
        String sentAt = Instant.now().toString();
        String payload = json.writeValueAsString(body);
        try {
            for (int attempt = 0; attempt < 4; attempt++) {
                if (attempt > 0) Thread.sleep((100L << (attempt-1)) + ThreadLocalRandom.current().nextInt(51));
                if (assigned.stream().noneMatch(partition -> partition.topic().equals(replyTopic))) continue;
                var future = new CompletableFuture<String>();
                pending.put(correlation, new Pending(key, replyTopic, future));
                var request = new ProducerRecord<String,String>(topic, key, payload);
                Map.of("correlationId",correlation,"idempotencyKey",correlation,"replyTo",replyTopic,
                        "sentAt",sentAt).forEach((name,value) ->
                        request.headers().add(name,value.getBytes(StandardCharsets.UTF_8)));
                try {
                    long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(2);
                    kafka.send(request).whenComplete((result,error) -> {
                        if (error != null) future.completeExceptionally(error);
                    });
                    T result = decode.apply(future.get(Math.max(0, deadline - System.nanoTime()), TimeUnit.NANOSECONDS));
                    if (result != null) return result;
                } catch (ExecutionException | TimeoutException | org.springframework.kafka.KafkaException | tools.jackson.core.JacksonException unavailable) {
                    // Retry the same logical read with its original correlation and idempotency keys.
                }
            }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        } finally {
            pending.remove(correlation);
        }
        throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Partner feedback unavailable.");
    }

    @Override
    public void onPartitionsAssigned(Map<TopicPartition,Long> assignments, ConsumerSeekCallback callback) {
        assigned.addAll(assignments.keySet());
    }

    @Override
    public void onPartitionsRevoked(Collection<TopicPartition> partitions) {
        assigned.removeAll(partitions);
    }

    // A separate reply group lets each replica receive replies for its own waiting callers.
    @KafkaListener(topics={REPLY,COMMENTS_REPLY}, groupId="pp-property-ratings-${random.uuid}", properties="auto.offset.reset=latest")
    public void receive(ConsumerRecord<String,String> record) {
        var header = record.headers().lastHeader("correlationId");
        if (header == null || header.value() == null) return;
        var waiter = pending.get(new String(header.value(), StandardCharsets.UTF_8));
        if (waiter == null || !waiter.key().equals(record.key()) || !waiter.topic().equals(record.topic())) return;
        if (record.value() != null) waiter.reply().complete(record.value());
    }
}
