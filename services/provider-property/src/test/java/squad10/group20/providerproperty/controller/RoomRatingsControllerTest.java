package squad10.group20.providerproperty.controller;

import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.TopicPartition;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.web.server.ResponseStatusException;
import squad10.group20.providerproperty.config.ProviderAccess.Provider;
import tools.jackson.databind.ObjectMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class RoomRatingsControllerTest {
    @Test void restErrorsExposeMessagesForRatingsAndComments() throws Exception {
        var controller = new RoomRatingsController(mock(KafkaTemplate.class), new ObjectMapper());
        var mvc = org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new CatalogueErrors()).build();
        var owner = new squad10.group20.providerproperty.config.ProviderAccess.Provider(
                java.util.UUID.randomUUID().toString(), "Example", "PROVIDER_RECEPTIONIST", "HOTEL", null);

        mvc.perform(get("/api/search/ratings"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("providerIds"));
        mvc.perform(get("/api/search/ratings").param("providerIds", owner.id()))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.message").value("Partner feedback unavailable."));
        mvc.perform(get("/api/search/providers/{id}/comments", java.util.UUID.randomUUID())
                        .requestAttr("catalogueProvider", owner))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("Review scope is restricted to the signed-in provider."));
    }

    @Test void exhaustedRetriesReturn503AndTheNextReadCanRecover() {
        KafkaTemplate<String,String> kafka = mock(KafkaTemplate.class);
        var controller = new RoomRatingsController(kafka, new ObjectMapper());
        controller.onPartitionsAssigned(Map.of(new TopicPartition(RoomRatingsController.REPLY, 0), 0L), null);
        var attempts = new java.util.concurrent.atomic.AtomicInteger();
        when(kafka.send(any(ProducerRecord.class))).thenAnswer(call -> {
            ProducerRecord<String,String> request = call.getArgument(0);
            String body = attempts.incrementAndGet() <= 4
                    ? """
                      {"status":"SUCCESS","providers":[{"providerId":"a","subcategories":[]}]}
                      """
                    : """
                      {"status":"SUCCESS","providers":[{"providerId":"a","overallRating":null,"overallRatingCount":0,"subcategories":[]}]}
                      """;
            var reply = new ConsumerRecord<>(RoomRatingsController.REPLY, 0, 0, "a", body);
            reply.headers().add(request.headers().lastHeader("correlationId"));
            controller.receive(reply);
            return CompletableFuture.completedFuture(null);
        });
        var unavailable = assertThrows(org.springframework.web.server.ResponseStatusException.class,
                () -> controller.ratings(List.of("a")));
        assertEquals(503, unavailable.getStatusCode().value());
        assertEquals(4, attempts.get());
        assertNull(controller.ratings(List.of("a")).getFirst().overallRating());
        assertEquals(5, attempts.get());
    }

    @Test void reviewPagesUseTheOwnerAndPreserveThePartnerCursor() {
        KafkaTemplate<String,String> kafka = mock(KafkaTemplate.class);
        var json = new ObjectMapper();
        var controller = new RoomRatingsController(kafka, json);
        var id = java.util.UUID.randomUUID();
        var owner = new squad10.group20.providerproperty.config.ProviderAccess.Provider(
                id.toString(), "Example", "PROVIDER_RECEPTIONIST", "HOTEL", null);
        controller.onPartitionsAssigned(Map.of(new TopicPartition(RoomRatingsController.COMMENTS_REPLY, 0), 0L), null);
        when(kafka.send(any(ProducerRecord.class))).thenAnswer(call -> {
            ProducerRecord<String,String> request = call.getArgument(0);
            assertEquals(RoomRatingsController.COMMENTS_REQUEST, request.topic());
            var body = json.readTree(request.value());
            assertEquals(id.toString(), body.path("providerId").stringValue(null));
            assertEquals("before", body.path("cursor").stringValue(null));
            var reply = new ConsumerRecord<>(RoomRatingsController.COMMENTS_REPLY, 0, 0, id.toString(),
                    """
                    {"status":"OK","items":[{"comment":"Good stay","createdAt":"2027-01-01T00:00:00Z"}],"nextCursor":"after"}
                    """);
            reply.headers().add(request.headers().lastHeader("correlationId"));
            controller.receive(reply);
            return CompletableFuture.completedFuture(null);
        });
        var page = controller.comments(id, "before", owner);
        assertEquals("Good stay", page.items().getFirst().comment());
        assertEquals("after", page.nextCursor());
    }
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
        assertThrows(org.springframework.web.server.ResponseStatusException.class,
                () -> controller.ratings(List.of("a")));
        verifyNoInteractions(kafka);
        controller.onPartitionsAssigned(Map.of(new TopicPartition(RoomRatingsController.REPLY, 0), 0L), null);
        var ids = new java.util.ArrayList<String>();
        var sentAt = new java.util.ArrayList<String>();
        when(kafka.send(any(ProducerRecord.class))).thenAnswer(call -> {
            ProducerRecord<String,String> request = call.getArgument(0);
            var correlation = request.headers().lastHeader("correlationId");
            ids.add(new String(correlation.value(), java.nio.charset.StandardCharsets.UTF_8));
            sentAt.add(new String(request.headers().lastHeader("sentAt").value(),
                    java.nio.charset.StandardCharsets.UTF_8));
            String valid = """
                    {"status":"SUCCESS","providers":[{"providerId":"a","overallRating":4.5,"overallRatingCount":42,
                    "subcategories":[{"category":"SERVICE","averageScore":4.8,"ratingCount":40,"presetOptions":[
                    {"starGroup":"4_5_STARS","optionCode":"FOOD","label":"Delicious food","selectionCount":21,"percentage":60.5}
                    ]}]}]}
                    """;
            String body = ids.size() == 1 ? valid.replace("60.5", "101") : valid;
            var reply = new ConsumerRecord<>(RoomRatingsController.REPLY, 0, 0, "a", body);
            reply.headers().add(correlation);
            controller.receive(reply);
            return CompletableFuture.completedFuture(null);
        });
        var stats = controller.ratings(List.of("a")).getFirst();
        assertEquals(4.5, stats.overallRating());
        assertEquals(42, stats.overallRatingCount());
        var category = stats.subcategories().getFirst();
        assertEquals(40, category.ratingCount());
        var preset = category.presetOptions().getFirst();
        assertEquals(21, preset.selectionCount());
        assertEquals(new java.math.BigDecimal("60.5"), preset.percentage());
        assertEquals(2, ids.size());
        assertEquals(ids.getFirst(), ids.getLast());
        assertEquals(sentAt.getFirst(), sentAt.getLast());
    }

    private static final java.util.UUID ID = java.util.UUID.randomUUID();
    private static final Provider OWNER = new Provider(ID.toString(), "Example", "PROVIDER_RECEPTIONIST", "HOTEL", null);
    private final java.util.List<ProducerRecord<String,String>> asked = new java.util.concurrent.CopyOnWriteArrayList<>();

    private interface Portal { void answer(RoomRatingsController controller, ProducerRecord<String,String> request); }

    /** The Customer Portal answers every request the same way. */
    @SuppressWarnings("unchecked")
    private RoomRatingsController controller(Portal portal) {
        KafkaTemplate<String,String> kafka = mock(KafkaTemplate.class);
        var controller = new RoomRatingsController(kafka, new ObjectMapper());
        controller.onPartitionsAssigned(Map.of(new TopicPartition(RoomRatingsController.REPLY, 0), 0L,
                new TopicPartition(RoomRatingsController.COMMENTS_REPLY, 0), 0L), null);
        when(kafka.send(any(ProducerRecord.class))).thenAnswer(call -> {
            asked.add(call.getArgument(0));
            portal.answer(controller, call.getArgument(0));
            return CompletableFuture.completedFuture(null);
        });
        return controller;
    }

    private static ConsumerRecord<String,String> reply(String topic, String key, String body, ProducerRecord<String,String> request) {
        var reply = new ConsumerRecord<>(topic, 0, 0, key, body);
        if (request != null) reply.headers().add(request.headers().lastHeader("correlationId"));
        return reply;
    }

    private RoomRatingsController comments(String body) {
        return controller((controller, request) -> controller.receive(reply(RoomRatingsController.COMMENTS_REPLY, request.key(), body, request)));
    }

    private static int refusal(org.junit.jupiter.api.function.Executable call) {
        return assertThrows(ResponseStatusException.class, call).getStatusCode().value();
    }

    @Test void aProviderReadsTheirOwnCommentsPageByPage() {
        var controller = comments("{\"status\":\"OK\",\"items\":[{\"comment\":\"Quiet room\",\"createdAt\":\"2026-12-01T00:00:00Z\"}],\"nextCursor\":\"next\"}");
        var page = controller.comments(ID, null, OWNER);
        assertEquals("Quiet room", page.items().getFirst().comment());
        assertEquals("next", page.nextCursor());
        controller.comments(ID, "next", OWNER);
        var json = new ObjectMapper();
        assertEquals(RoomRatingsController.COMMENTS_REQUEST, asked.getFirst().topic());
        assertEquals(ID.toString(), json.readTree(asked.getFirst().value()).path("providerId").asString());
        assertFalse(json.readTree(asked.getFirst().value()).has("cursor"));
        assertEquals("next", json.readTree(asked.getLast().value()).path("cursor").asString());
        assertEquals(400, refusal(() -> controller.comments(ID, " ", OWNER)));
        assertEquals(2, asked.size());
    }

    @ParameterizedTest
    @CsvSource({"FORBIDDEN,403", "INVALID_CURSOR,400"})
    void aRefusalOfTheCustomerPortalIsPassedOnWithoutAskingAgain(String status, int expected) {
        var controller = comments("{\"status\":\"" + status + "\"}");
        assertEquals(expected, refusal(() -> controller.comments(ID, null, OWNER)));
        assertEquals(1, asked.size());
    }

    /** No answer is not "no ratings": the page has to offer another try. */
    @ParameterizedTest
    @ValueSource(strings = {"{\"status\":\"UNAVAILABLE\",\"providers\":[]}", "{\"status\":\"SUCCESS\",\"providers\":[]}", "{\"status\":\"SUCCESS\"}",
            "{\"status\":\"SUCCESS\",\"providers\":[{\"providerId\":\"another\",\"overallRatingCount\":0}]}",
            "{\"status\":\"SUCCESS\",\"providers\":[{\"providerId\":\"a\",\"overallRating\":null,\"overallRatingCount\":0,\"subcategories\":[]},{\"providerId\":\"a\",\"overallRating\":null,\"overallRatingCount\":0,\"subcategories\":[]}]}", "null", "not json"})
    void anAnswerThatCannotBeUsedIsAnOutageAfterFourTries(String body) {
        var controller = controller((c, request) -> c.receive(reply(RoomRatingsController.REPLY, request.key(), body, request)));
        assertEquals(503, refusal(() -> controller.ratings(List.of("a"))));
        assertEquals(4, asked.size());
        assertEquals(1, asked.stream().map(r -> new String(r.headers().lastHeader("correlationId").value())).distinct().count());
    }

    @Test void nobodyRatedYetIsAnAnswerToo() {
        var controller = controller((c, request) -> c.receive(reply(RoomRatingsController.REPLY, request.key(),
                "{\"status\":\"SUCCESS\",\"providers\":[{\"providerId\":\"a\",\"overallRating\":null,\"overallRatingCount\":0,\"subcategories\":[]}]}", request)));
        var stats = controller.ratings(List.of("a")).getFirst();
        assertNull(stats.overallRating());
        assertEquals(0, stats.overallRatingCount());
        assertEquals(1, asked.size());
    }

    @Test void onlyTheAnswerToThisQuestionCounts() {
        String good = "{\"status\":\"SUCCESS\",\"providers\":[{\"providerId\":\"a\",\"overallRating\":%s,\"overallRatingCount\":1,\"subcategories\":[]}]}";
        var controller = controller((c, request) -> {
            c.receive(reply(RoomRatingsController.REPLY, "a", good.formatted("1"), null));
            var foreign = new ConsumerRecord<>(RoomRatingsController.REPLY, 0, 0, "a", good.formatted("2"));
            foreign.headers().add("correlationId", "somebody-elses".getBytes());
            c.receive(foreign);
            c.receive(reply(RoomRatingsController.REPLY, "b", good.formatted("3"), request));
            c.receive(reply(RoomRatingsController.COMMENTS_REPLY, "a", good.formatted("4"), request));
            c.receive(reply(RoomRatingsController.REPLY, "a", null, request));
            c.receive(reply(RoomRatingsController.REPLY, "a", good.formatted("5"), request));
        });
        assertEquals(5.0, controller.ratings(List.of("a")).getFirst().overallRating());
        assertEquals(1, asked.size());
    }

    @Test void aListOfProvidersThatMakesNoSenseIsRefusedWithoutAsking() {
        var controller = controller((c, request) -> { });
        for (var ids : List.of(List.<String>of(), List.of("a", "a"), List.of(" "), List.of("x".repeat(65)),
                java.util.stream.IntStream.range(0, 51).mapToObj(String::valueOf).toList()))
            assertEquals(400, refusal(() -> controller.ratings(ids)));
        assertEquals(0, asked.size());
    }
}
