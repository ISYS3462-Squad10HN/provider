package squad10.group20.providerproperty.controller;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import squad10.group20.providerproperty.dto.PropertyMessages.*;
import squad10.group20.providerproperty.dto.PropertyMessages.Error;
import squad10.group20.providerproperty.service.PropertyService;

@Component
public class PropertyKafkaController {
    static final String EVENT_REQUEST = "rs.cp.pp.event-suggestion.request";
    static final String EVENT_REPLY = "rs.pp.cp.event-suggestion.reply";
    private static final Error UNAVAILABLE = new Error("ERR_SOURCE_UNAVAILABLE", "Property data is temporarily unavailable.");
    private final PropertyService service;
    private final EventSuggestions events;
    private final ObjectMapper json;
    private final KafkaTemplate<String, String> kafka;
    private final String searchReply;
    private final String roomsReply;

    public PropertyKafkaController(PropertyService service, EventSuggestions events,
            ObjectMapper json, KafkaTemplate<String, String> kafka,
            @Value("${property.kafka.search-reply}") String searchReply,
            @Value("${property.kafka.rooms-reply}") String roomsReply) {
        this.service = service;
        this.events = events;
        this.json = json;
        this.kafka = kafka;
        this.searchReply = searchReply;
        this.roomsReply = roomsReply;
    }

    @KafkaListener(topics = EVENT_REQUEST, autoStartup = "${PROPERTY_KAFKA_EVENTS_ENABLED:false}")
    public void eventSuggestions(ConsumerRecord<String, String> record) throws Exception {
        RequestHeaders headers = headers(record, EVENT_REPLY);
        var event = json.readValue(record.value(), EventSuggestions.Request.class);
        EventSuggestions.validate(event, record.key());
        if (!service.bindRequest("events", headers.correlationId(), record.value())) {
            throw new IllegalArgumentException("Event correlation was reused with a different request.");
        }
        send(record, headers, events.rank(event));
    }

    @KafkaListener(topics = "${property.kafka.search-request}")
    public void search(ConsumerRecord<String, String> record) throws Exception {
        RequestHeaders headers = headers(record, searchReply);
        String mode = recognizedMode(record.value());
        boolean ours;
        try {
            ours = record.value() == null || service.bindRequest("search", headers.idempotencyKey(), record.value());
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
            var body = json.readTree(record.value());
            if (body == null || !body.isObject() || !optionalInteger(body, "roomQuantity")
                    || !optionalInteger(body, "adults") || !optionalInteger(body, "children")
                    || !optionalInteger(body, "limit")) {
                throw new IllegalArgumentException("Invalid search fields");
            }
            request = json.treeToValue(body, SearchRequest.class);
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
        var body = json.readTree(record.value());
        String providerId = body == null ? null : body.path("providerId").stringValue(null);
        if (providerId == null || providerId.isBlank() || providerId.length() > 64) {
            throw new IllegalArgumentException("Invalid provider ID");
        }
        String city = body.path("cityCode").stringValue(null);
        boolean invalidCity = body.hasNonNull("cityCode") && (city == null || !city.matches("[A-Z]{2}-[A-Z]{3}"));
        if (invalidCity || (body.hasNonNull("roomId") && !body.path("roomId").isString())
                || !optionalInteger(body, "roomQuantity")) {
            send(record, headers, roomsFailure(providerId, invalidCity ? null : city,
                    "ERR_INVALID_REQUEST", "Invalid room request."));
            return;
        }
        RoomsReply reply;
        try {
            RoomsRequest request = json.treeToValue(body, RoomsRequest.class);
            if (service.bindRequest("rooms", headers.idempotencyKey(), record.value())) {
                reply = service.rooms(request);
            } else {
                reply = roomsFailure(providerId, city, "ERR_IDEMPOTENCY_CONFLICT", "Request key was reused.");
            }
        } catch (JacksonException exception) {
            reply = roomsFailure(providerId, city, "ERR_INVALID_REQUEST", "Invalid room request.");
        } catch (DataAccessException exception) {
            reply = roomsFailure(providerId, city, "ERR_SOURCE_UNAVAILABLE", "Property data is temporarily unavailable.");
        }
        send(record, headers, reply);
    }

    private static RoomsReply roomsFailure(String providerId, String city, String code, String message) {
        return new RoomsReply("FAILURE", providerId, null, null, List.of(), new Error(code, message), city);
    }

    private static boolean optionalInteger(JsonNode body, String field) {
        var value = body.path(field);
        return !body.hasNonNull(field) || (value.isIntegralNumber() && value.canConvertToInt());
    }

    /** The agreed mode goes back in every answer, also when the rest of the request can't be read or looked up. */
    private String recognizedMode(String value) {
        try {
            var request = json.readTree(value);
            return request == null ? null : SearchRequest.recognizedMode(request.path("matchMode").stringValue(null));
        } catch (RuntimeException unreadable) {
            return null;
        }
    }

    private RequestHeaders headers(ConsumerRecord<String, String> record, String expectedReply) {
        String correlation = header(record, "correlationId");
        String key = header(record, "idempotencyKey");
        String reply = header(record, "replyTo");
        String sent = header(record, "sentAt");
        if (!UUID.fromString(correlation).toString().equalsIgnoreCase(correlation)) {
            throw new IllegalArgumentException("Invalid correlation ID");
        }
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
