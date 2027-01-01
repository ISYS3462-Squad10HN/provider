package squad10.group20.providerproperty.controller;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.kafka.core.KafkaTemplate;
import squad10.group20.providerproperty.dto.PropertyMessages.Room;
import squad10.group20.providerproperty.dto.PropertyMessages.RoomsReply;
import squad10.group20.providerproperty.dto.PropertyMessages.RoomsRequest;
import squad10.group20.providerproperty.service.PropertyService;
import tools.jackson.databind.ObjectMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class PropertyKafkaControllerTest {
    private static final String REQUEST = "rs.cp.pp.provider-rooms.request";
    private static final String REPLY = "rs.pp.cp.provider-rooms.reply";
    private static final String CORRELATION = "130f5ea3-804f-4fbd-b687-31c904cfbe26";
    private static final String KEY = "room-lookup-operation";
    private static final String BODY = """
            {"providerId":"provider-1","roomId":"room-1","cityCode":"JP-TYO"}
            """;

    private final ObjectMapper json = new ObjectMapper();
    private final PropertyService service = mock(PropertyService.class);
    @SuppressWarnings("unchecked")
    private final KafkaTemplate<String, String> kafka = mock(KafkaTemplate.class);
    private final EventSuggestions events = mock(EventSuggestions.class);
    private final PropertyKafkaController controller = new PropertyKafkaController(service, events, json, kafka,
            "rs.pp.cp.room-search.reply", REPLY);

    @Test
    void eventReplyUsesTheCpTopicFavoriteKeyAndOriginalCorrelation() throws Exception {
        String payload = """
                {"favoriteId":"provider-1","eventId":"event-1","eventName":"Festival","eventCity":"Seoul",
                 "eventCountry":"KR","eventCityCode":"KR-SEL","eventStartDate":"2027-01-10","eventEndDate":"2027-01-12"}
                """;
        var request = request(PropertyKafkaController.EVENT_REQUEST, PropertyKafkaController.EVENT_REPLY, payload);
        when(service.bindRequest("events", CORRELATION, payload)).thenReturn(true);
        when(events.rank(any())).thenReturn(new EventSuggestions.Reply("provider-1", "event-1", "Festival", "Seoul",
                "KR", "KR-SEL", java.time.LocalDate.parse("2027-01-10"), java.time.LocalDate.parse("2027-01-12"),
                "NO_AVAILABLE_PROVIDERS", java.time.Instant.now(), List.of()));
        when(kafka.send(any(ProducerRecord.class))).thenReturn(CompletableFuture.completedFuture(null),
                CompletableFuture.failedFuture(new IllegalStateException("broker down")));
        controller.eventSuggestions(request);
        assertThrows(java.util.concurrent.ExecutionException.class, () -> controller.eventSuggestions(request));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<ProducerRecord<String, String>> reply = ArgumentCaptor.forClass(ProducerRecord.class);
        verify(kafka, times(2)).send(reply.capture());
        var record = reply.getAllValues().getFirst();
        assertEquals(PropertyKafkaController.EVENT_REPLY, record.topic());
        assertEquals("provider-1", record.key());
        assertEquals(CORRELATION, new String(record.headers().lastHeader("correlationId").value(), StandardCharsets.UTF_8));
        var body = json.readTree(record.value());
        assertEquals("KR-SEL", body.path("eventCityCode").stringValue(null));
        assertEquals("Festival", body.path("eventName").stringValue(null));
        assertEquals("2027-01-10", body.path("eventStartDate").stringValue(null));
        assertEquals("2027-01-12", body.path("eventEndDate").stringValue(null));
        assertThrows(IllegalArgumentException.class, () -> controller.eventSuggestions(
                request(PropertyKafkaController.EVENT_REQUEST, PropertyKafkaController.EVENT_REPLY,
                        payload.replace("provider-1", "another-favorite"))));
    }

    @ParameterizedTest
    @ValueSource(strings = {"ERR_INVALID_REQUEST", "ERR_IDEMPOTENCY_CONFLICT", "ERR_SOURCE_UNAVAILABLE", "SUCCESS"})
    void searchRepliesPreserveCorrelationAndMode(String outcome) throws Exception {
        String topic = "rs.pp.cp.room-search.reply";
        String payload = """
                {"matchMode":"EXACT","city":"Tokyo","country":"JP","cityCode":"JP-TYO","limit":1}
                """;
        if ("ERR_INVALID_REQUEST".equals(outcome)) {
            payload = payload.replace("\"limit\":1", "\"limit\":[]");
        }
        var binding = when(service.bindRequest("search", KEY, payload));
        if ("ERR_SOURCE_UNAVAILABLE".equals(outcome)) {
            binding.thenThrow(new DataAccessResourceFailureException("private detail"));
        } else {
            binding.thenReturn(!"ERR_IDEMPOTENCY_CONFLICT".equals(outcome));
        }
        if ("SUCCESS".equals(outcome)) {
            when(service.search(any())).thenReturn(new squad10.group20.providerproperty.dto.PropertyMessages.SearchReply(
                    "EXACT", "SUCCESS", List.of(), null, false, null));
        }
        var request = request("rs.cp.pp.room-search.request", topic, payload);
        when(kafka.send(any(ProducerRecord.class))).thenReturn(CompletableFuture.completedFuture(null));
        controller.search(request);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<ProducerRecord<String, String>> reply = ArgumentCaptor.forClass(ProducerRecord.class);
        verify(kafka).send(reply.capture());
        assertEquals(topic, reply.getValue().topic());
        assertEquals(CORRELATION, new String(reply.getValue().headers().lastHeader("correlationId").value(), StandardCharsets.UTF_8));
        var body = json.readTree(reply.getValue().value());
        assertEquals("EXACT", body.path("matchMode").asText());
        assertTrue(body.path("nextCursor").isNull());
        assertEquals(0, body.path("items").size());
        if ("SUCCESS".equals(outcome)) {
            assertEquals("SUCCESS", body.path("status").asText());
        } else {
            assertEquals("FAILURE", body.path("status").asText());
            assertEquals(outcome, body.path("error").path("errorCode").asText());
            verify(service, never()).search(any());
        }
        assertFalse(reply.getValue().value().contains("private detail"));
    }

    @Test
    void rejectsNonCanonicalSearchCorrelationBeforeLookingUpData() {
        var request = request("rs.cp.pp.room-search.request", "rs.pp.cp.room-search.reply", "{}");
        header(request, "correlationId", "1-1-1-1-1");
        assertThrows(IllegalArgumentException.class, () -> controller.search(request));
        verifyNoInteractions(service, kafka);
    }

    @ParameterizedTest
    @ValueSource(strings = {"\"roomQuantity\":1.5", "\"adults\":\"2\"", "\"children\":true", "\"limit\":2147483648"})
    void rejectsNonIntegerSearchFieldsWithACorrelatedReply(String field) throws Exception {
        String topic = "rs.pp.cp.room-search.reply";
        String payload = "{\"matchMode\":\"EXACT\",\"city\":\"Tokyo\",\"country\":\"JP\",\"cityCode\":\"JP-TYO\"," + field + "}";
        when(service.bindRequest("search", KEY, payload)).thenReturn(true);
        when(kafka.send(any(ProducerRecord.class))).thenReturn(CompletableFuture.completedFuture(null));

        controller.search(request("rs.cp.pp.room-search.request", topic, payload));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<ProducerRecord<String, String>> reply = ArgumentCaptor.forClass(ProducerRecord.class);
        verify(kafka).send(reply.capture());
        var sent = reply.getValue();
        assertEquals(topic, sent.topic());
        assertEquals("provider-1", sent.key());
        assertEquals(CORRELATION, new String(sent.headers().lastHeader("correlationId").value(), StandardCharsets.UTF_8));
        var body = json.readTree(sent.value());
        assertEquals("EXACT", body.path("matchMode").asText());
        assertEquals("ERR_INVALID_REQUEST", body.path("error").path("errorCode").asText());
        verify(service, never()).search(any());
    }

    @Test
    void sendsCorrelatedRoomDetailsAndCanReplyAgainToTheSameRequest() throws Exception {
        var query = new RoomsRequest("provider-1", "room-1", null, null, null, "JP-TYO");
        var room = new Room("room-1", "branch-1", null, "Double", "DOUBLE_BED", 0, new BigDecimal("58.00"),
                List.of("FREE_WIFI"), List.of("https://rooms.example.test/room.png"), null);
        when(service.bindRequest("rooms", KEY, BODY)).thenReturn(true);
        when(service.rooms(query)).thenReturn(
                new RoomsReply("SUCCESS", "provider-1", "Provider", "HOTEL", List.of(room), null, "JP-TYO"));
        when(kafka.send(any(ProducerRecord.class))).thenReturn(CompletableFuture.completedFuture(null));

        controller.rooms(request(BODY));
        controller.rooms(request(BODY));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<ProducerRecord<String, String>> replies = ArgumentCaptor.forClass(ProducerRecord.class);
        verify(kafka, times(2)).send(replies.capture());
        for (var reply : replies.getAllValues()) {
            assertEquals(REPLY, reply.topic());
            assertEquals("provider-1", reply.key());
            assertEquals(CORRELATION, new String(reply.headers().lastHeader("correlationId").value(), StandardCharsets.UTF_8));
            assertEquals("test-trace", new String(reply.headers().lastHeader("traceparent").value(), StandardCharsets.UTF_8));
            var body = json.readTree(reply.value());
            assertEquals("JP-TYO", body.path("cityCode").asText());
            var listing = body.path("rooms").get(0);
            assertEquals("room-1", listing.path("roomId").asText());
            assertEquals("branch-1", listing.path("branchId").asText());
            assertEquals(0, listing.path("availableQuantity").asInt());
            assertFalse(listing.has("branchAddress"));
            assertTrue(listing.path("discountPolicy").isNull());
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"providerId\":\"provider-1\",\"cityCode\":\"JP-TYO\",\"checkInDate\":\"invalid\"}",
            "{\"providerId\":\"provider-1\",\"cityCode\":\"JP-TYO\",\"roomQuantity\":1.5}"
    })
    void returnsAReplyForAnInvalidPayloadWithAnIdentifiableProvider(String payload) throws Exception {
        assertFailure(payload, "ERR_INVALID_REQUEST");
        verifyNoInteractions(service);
    }

    @Test
    void returnsAReplyWhenTheRequestBindingAlreadyBelongsToAnotherPayload() throws Exception {
        when(service.bindRequest("rooms", KEY, BODY)).thenReturn(false);
        assertFailure(BODY, "ERR_IDEMPOTENCY_CONFLICT");
        verify(service, never()).rooms(any());
    }

    @Test
    void returnsAReplyWhenTheDirectoryIsUnavailable() throws Exception {
        when(service.bindRequest("rooms", KEY, BODY)).thenThrow(new DataAccessResourceFailureException("private detail"));
        assertFailure(BODY, "ERR_SOURCE_UNAVAILABLE");
        verify(service, never()).rooms(any());
    }

    @Test
    void letsKafkaRecoverRequestsWithoutAValidProviderOrReplyTopic() {
        assertThrows(IllegalArgumentException.class, () -> controller.rooms(request("{}")));
        var wrongTopic = request(BODY);
        header(wrongTopic, "replyTo", "unrelated.topic");
        assertThrows(IllegalArgumentException.class, () -> controller.rooms(wrongTopic));
        verifyNoInteractions(service, kafka);
    }

    private void assertFailure(String payload, String code) throws Exception {
        when(kafka.send(any(ProducerRecord.class))).thenReturn(CompletableFuture.completedFuture(null));
        controller.rooms(request(payload));
        @SuppressWarnings("unchecked")
        ArgumentCaptor<ProducerRecord<String, String>> reply = ArgumentCaptor.forClass(ProducerRecord.class);
        verify(kafka).send(reply.capture());
        assertEquals(REPLY, reply.getValue().topic());
        assertEquals(CORRELATION, new String(reply.getValue().headers().lastHeader("correlationId").value(), StandardCharsets.UTF_8));
        var body = json.readTree(reply.getValue().value());
        assertEquals("FAILURE", body.path("status").asText());
        assertEquals("provider-1", body.path("providerId").asText());
        assertEquals("JP-TYO", body.path("cityCode").asText());
        assertTrue(body.path("rooms").isArray());
        assertEquals(0, body.path("rooms").size());
        assertEquals(code, body.path("error").path("errorCode").asText());
        assertFalse(reply.getValue().value().contains("private detail"));
    }

    private static ConsumerRecord<String, String> request(String body) {
        return request(REQUEST, REPLY, body);
    }

    private static ConsumerRecord<String, String> request(String topic, String replyTopic, String body) {
        var record = new ConsumerRecord<>(topic, 0, 0, "provider-1", body);
        header(record, "correlationId", CORRELATION);
        header(record, "idempotencyKey", KEY);
        header(record, "replyTo", replyTopic);
        header(record, "sentAt", "2026-12-29T00:00:00Z");
        header(record, "traceparent", "test-trace");
        return record;
    }

    private static void header(ConsumerRecord<String, String> record, String name, String value) {
        record.headers().add(name, value.getBytes(StandardCharsets.UTF_8));
    }
}
