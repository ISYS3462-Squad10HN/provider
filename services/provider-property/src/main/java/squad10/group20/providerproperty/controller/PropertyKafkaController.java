package squad10.group20.providerproperty.controller;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;
import squad10.group20.providerproperty.dto.PropertyMessages.*;
import squad10.group20.providerproperty.dto.PropertyMessages.Error;
import squad10.group20.providerproperty.service.PropertyService;

@Component
public class PropertyKafkaController {
    private static final Error UNAVAILABLE = new Error("ERR_SOURCE_UNAVAILABLE", "Property data is temporarily unavailable.");
    private final PropertyService service;
    private final ObjectMapper json;
    private final KafkaTemplate<String, String> kafka;
    private final String searchReply;
    private final String roomsReply;

    public PropertyKafkaController(PropertyService service, ObjectMapper json, KafkaTemplate<String, String> kafka,
            @Value("${property.kafka.search-reply}") String searchReply,
            @Value("${property.kafka.rooms-reply}") String roomsReply) {
        this.service = service;
        this.json = json;
        this.kafka = kafka;
        this.searchReply = searchReply;
        this.roomsReply = roomsReply;
    }

    @KafkaListener(topics = "${property.kafka.search-request}")
    public void search(ConsumerRecord<String, String> record) throws Exception {
        RequestHeaders headers = headers(record, searchReply);
        String mode = recognizedMode(record.value());
        boolean ours;
        try {
            ours = service.bindRequest("search", headers.idempotencyKey(), record.value());
        } catch (DataAccessException down) {
            send(record, headers, new SearchReply(mode, "FAILURE", java.util.List.of(), null, false, UNAVAILABLE));
            return;
        }
        if (!ours) {
            send(record, headers, new SearchReply(mode, "FAILURE", java.util.List.of(), null, false,
                    new Error("ERR_IDEMPOTENCY_CONFLICT", "Request key was reused.")));
            return;
        }
        SearchRequest request;
        try {
            request = json.readValue(record.value(), SearchRequest.class);
            if (request == null) throw new IllegalArgumentException("Empty request");
        } catch (RuntimeException exception) {
            send(record, headers, new SearchReply(mode, "FAILURE", java.util.List.of(), null, false,
                    new Error("ERR_INVALID_REQUEST", "Invalid search request.")));
            return;
        }
        SearchReply reply;
        try {
            reply = service.search(request);
        } catch (DataAccessException down) {
            reply = new SearchReply(mode, "FAILURE", java.util.List.of(), null, false, UNAVAILABLE);
        }
        send(record, headers, reply);
    }

    @KafkaListener(topics = "${property.kafka.rooms-request}")
    public void rooms(ConsumerRecord<String, String> record) throws Exception {
        RequestHeaders headers = headers(record, roomsReply);
        RoomsRequest request = json.readValue(record.value(), RoomsRequest.class);
        if (request == null || request.providerId() == null || request.providerId().isBlank()) {
            throw new IllegalArgumentException("Missing provider ID");
        }
        boolean ours;
        try {
            ours = service.bindRequest("rooms", headers.idempotencyKey(), record.value());
        } catch (DataAccessException down) {
            send(record, headers, new RoomsReply("FAILURE", request.providerId(), null, null, java.util.List.of(), UNAVAILABLE));
            return;
        }
        if (!ours) {
            throw new IllegalArgumentException("Request key was reused");
        }
        send(record, headers, service.rooms(request));
    }

    /** The agreed mode goes back in every answer, also when the rest of the request can't be read or looked up. */
    private String recognizedMode(String value) {
        try {
            var request = json.readTree(value);
            String mode = request == null ? null : request.path("matchMode").stringValue(null);
            return "EXACT".equals(mode) || "FULL_TEXT_V1".equals(mode) ? mode : null;
        } catch (RuntimeException unreadable) {
            return null;
        }
    }

    private RequestHeaders headers(ConsumerRecord<String, String> record, String expectedReply) {
        String correlation = header(record, "correlationId");
        String key = header(record, "idempotencyKey");
        String reply = header(record, "replyTo");
        String sent = header(record, "sentAt");
        UUID.fromString(correlation);
        Instant.parse(sent);
        if (key.length() < 16 || key.length() > 128 || !expectedReply.equals(reply)) {
            throw new IllegalArgumentException("Invalid request headers");
        }
        return new RequestHeaders(correlation, key, reply, sent, optionalHeader(record, "traceparent"));
    }

    private String optionalHeader(ConsumerRecord<String, String> record, String name) {
        var header = record.headers().lastHeader(name);
        return header == null || header.value() == null ? null : new String(header.value(), StandardCharsets.UTF_8);
    }

    private String header(ConsumerRecord<String, String> record, String name) {
        String value = optionalHeader(record, name);
        if (value == null || value.isBlank()) throw new IllegalArgumentException("Missing request header");
        return value;
    }

    private void send(ConsumerRecord<String, String> request, RequestHeaders headers, Object body) throws Exception {
        var reply = new ProducerRecord<String, String>(headers.replyTo(), request.key(), json.writeValueAsString(body));
        reply.headers().add("correlationId", headers.correlationId().getBytes(StandardCharsets.UTF_8));
        if (headers.traceparent() != null) reply.headers().add("traceparent", headers.traceparent().getBytes(StandardCharsets.UTF_8));
        kafka.send(reply).get(5, TimeUnit.SECONDS);
    }
}
