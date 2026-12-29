package squad10.group20.providerproperty.service;

import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Component
public class PmsExchange {
    private final KafkaTemplate<String, String> kafka;
    private final ObjectMapper json;
    private final Environment environment;
    private final String squadCode;
    private final String peerSquadCode;

    public PmsExchange(KafkaTemplate<String, String> kafka, ObjectMapper json, Environment environment,
            @Value("${property.pms.squad-code}") String squadCode,
            @Value("${property.pms.peer-squad-code}") String peerSquadCode) {
        this.kafka = kafka;
        this.json = json;
        this.environment = environment;
        this.squadCode = squadCode;
        this.peerSquadCode = peerSquadCode;
    }

    public Instant activeUntil(String providerId) {
        String expiry = environment.getProperty("property.pms.entitlements." + providerId);
        Instant validTo = expiry == null ? Instant.MIN : Instant.parse(expiry);
        if (!validTo.isAfter(Instant.now())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "An active partner subscription is required.");
        }
        return validTo;
    }

    public void send(String topic, String replyTo, String key, UUID correlationId, int attempt, JsonNode payload)
            throws InterruptedException, java.util.concurrent.TimeoutException, java.util.concurrent.ExecutionException {
        var envelope = json.createObjectNode()
                .put("messageId", UUID.randomUUID().toString())
                .put("correlationId", correlationId.toString())
                .put("type", topic)
                .put("version", 1)
                .put("source", "PP")
                .put("squadCode", squadCode)
                .put("sentAt", Instant.now().toString())
                .put("replyTo", replyTo)
                .put("attempt", attempt);
        envelope.set("payload", payload);
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        kafka.send(topic, key, json.writeValueAsString(envelope))
                .get(Math.max(0, deadline - System.nanoTime()), TimeUnit.NANOSECONDS);
    }

    public JsonNode response(String topic, String value) {
        JsonNode envelope = json.readTree(value);
        if (envelope == null || !envelope.isObject() || !topic.equals(envelope.path("type").asText())
                || !envelope.path("version").isIntegralNumber() || envelope.path("version").asInt() != 1
                || !"PMS".equals(envelope.path("source").asText())
                || envelope.path("squadCode").asText().isBlank()
                || (!peerSquadCode.isBlank() && !peerSquadCode.equals(envelope.path("squadCode").asText()))) {
            throw new IllegalArgumentException("Unexpected PMS response envelope.");
        }
        UUID.fromString(envelope.path("messageId").asText());
        UUID.fromString(envelope.path("correlationId").asText());
        Instant.parse(envelope.path("sentAt").asText());
        String status = envelope.path("status").asText();
        boolean successful = "SUCCESS".equals(status);
        if (successful ? !envelope.path("payload").isObject() || envelope.hasNonNull("error")
                : (!("ERROR".equals(status) || "FAILURE".equals(status)) || !envelope.path("payload").isNull()
                    || !envelope.path("error").path("code").isTextual()
                    || envelope.path("error").path("code").asText().isBlank())) {
            throw new IllegalArgumentException("Invalid PMS response body.");
        }
        return envelope;
    }
}
