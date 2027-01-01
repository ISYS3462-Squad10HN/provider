package squad10.group20.providerproperty;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.kafka.core.KafkaTemplate;
import squad10.group20.providerproperty.controller.PropertyKafkaController;
import squad10.group20.providerproperty.dto.PropertyMessages.*;
import squad10.group20.providerproperty.repository.PropertyRepository;
import squad10.group20.providerproperty.service.PropertyServiceImpl;
import squad10.group20.providerproperty.service.UsdPrices;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** The requests the Customer Portal sends over Kafka: what is answered, what is refused, and what never gets a reply. */
@SuppressWarnings("unchecked")
class PropertyMessagesTest {
    private static final String CORRELATION = UUID.randomUUID().toString();
    private static final String SEARCH = """
            {"city":"Tokyo","country":"JP","cityCode":"JP-TYO","limit":10}""";
    private final PropertyRepository repository = mock(PropertyRepository.class);
    private final KafkaTemplate<String, String> kafka = mock(KafkaTemplate.class);
    private final PropertyServiceImpl service = new PropertyServiceImpl(repository,
            new UsdPrices(BigDecimal.valueOf(150), BigDecimal.valueOf(1400)));
    private final PropertyKafkaController messages = new PropertyKafkaController(service,
            mock(squad10.group20.providerproperty.controller.EventSuggestions.class),
            new ObjectMapper(), kafka, "search.reply", "rooms.reply");

    @BeforeEach void aWorkingDatabase() {
        when(kafka.send(any(ProducerRecord.class))).thenReturn(CompletableFuture.completedFuture(null));
        when(repository.bindRequest(any(), any(), any())).thenReturn(true);
        when(repository.market("JP", "JP-TYO")).thenReturn(Optional.of(new Market("JP", "JP-TYO", "Tokyo", "Asia/Tokyo")));
        when(repository.countriesForProvider("p")).thenReturn(List.of("JP"));
    }

    private static Listing listing(int available, int listed) {
        return new Listing("p", "Akane", "HOTEL", null, "b", "1 Street", "JP-TYO", "r", "Double", "DOUBLE_BED", listed,
                available, 2, new BigDecimal("15000"), "JPY", List.of("KITCHEN"), List.of(), null);
    }

    private static ConsumerRecord<String, String> request(String value, String replyTo, Map<String, String> changed) {
        var record = new ConsumerRecord<>("request", 0, 0, "key", value);
        var headers = new java.util.HashMap<>(Map.of("correlationId", CORRELATION, "idempotencyKey", "0123456789abcdef",
                "replyTo", replyTo, "sentAt", Instant.now().toString(), "traceparent", "trace"));
        headers.putAll(changed);
        headers.forEach((name, text) -> { if (!text.isEmpty()) record.headers().add(name, text.getBytes(StandardCharsets.UTF_8)); });
        return record;
    }

    private JsonNode reply() {
        ArgumentCaptor<ProducerRecord<String, String>> sent = ArgumentCaptor.forClass(ProducerRecord.class);
        verify(kafka).send(sent.capture());
        var record = sent.getValue();
        assertEquals("key", record.key());
        assertEquals(CORRELATION, new String(record.headers().lastHeader("correlationId").value(), StandardCharsets.UTF_8));
        assertEquals("trace", new String(record.headers().lastHeader("traceparent").value(), StandardCharsets.UTF_8));
        return new ObjectMapper().readTree(record.value());
    }

    @Test void aSearchIsAnsweredWithTheAgreedShape() throws Exception {
        when(repository.listings("JP", "JP-TYO", null, null, null, null)).thenReturn(List.of(listing(3, 5)));
        messages.search(request(SEARCH, "search.reply", Map.of()));
        JsonNode reply = reply();
        assertEquals("SUCCESS", reply.path("status").asString());
        assertTrue(reply.has("nextCursor") && reply.path("nextCursor").isNull());
        assertFalse(reply.has("error"));
        assertFalse(reply.path("items").path(0).has("logoUrl"));
        assertEquals(3, reply.path("items").path(0).path("totalAvailableRooms").asInt());
    }

    @Test void theRoomsOfAProviderAreAnswered() throws Exception {
        when(repository.listings("JP", null, "p", null, null, null)).thenReturn(List.of(listing(3, 5)));
        messages.rooms(request("{\"providerId\":\"p\"}", "rooms.reply", Map.of()));
        JsonNode room = reply().path("rooms").path(0);
        assertEquals("r", room.path("roomId").asString());
        assertTrue(room.has("discountPolicy") && room.path("discountPolicy").isNull());
        assertEquals(0, new BigDecimal("100").compareTo(room.path("pricePerNight").decimalValue()));
    }

    @ParameterizedTest
    @ValueSource(strings = {"not json", "null", "{\"limit\":\"many\"}", "{\"checkInDate\":\"tomorrow\"}"})
    void aSearchThatCannotBeReadIsRefusedWithAReply(String value) throws Exception {
        messages.search(request(value, "search.reply", Map.of()));
        assertEquals("ERR_INVALID_REQUEST", reply().path("error").path("errorCode").asString());
    }

    private static final String EXACT = SEARCH.replace("{", "{\"matchMode\":\"EXACT\",");

    /** The Customer Portal checks the mode before it reads the error, so every failure must name the one it asked for. */
    @Test void everyFailureRepeatsTheRequestedMode() throws Exception {
        when(repository.bindRequest(any(), any(), any())).thenThrow(new DataAccessResourceFailureException("down"));
        messages.search(request(EXACT, "search.reply", Map.of()));
        assertFailure("EXACT", "ERR_SOURCE_UNAVAILABLE");
        reset(repository);
        messages.search(request(EXACT, "search.reply", Map.of()));
        assertFailure("EXACT", "ERR_IDEMPOTENCY_CONFLICT");
        when(repository.bindRequest(any(), any(), any())).thenReturn(true);
        messages.search(request("{\"matchMode\":\"EXACT\",\"limit\":\"many\"}", "search.reply", Map.of()));
        assertFailure("EXACT", "ERR_INVALID_REQUEST");
        messages.search(request(EXACT.replace("JP-TYO", "TYO"), "search.reply", Map.of()));
        assertFailure("EXACT", "ERR_INVALID_REQUEST");
    }

    @ParameterizedTest
    @ValueSource(strings = {"EXACT", "FULL_TEXT_V1"})
    void recognizedModesSurviveEverySearchFailure(String mode) throws Exception {
        String body = SEARCH.replace("{", "{\"matchMode\":\"" + mode + "\",");
        when(repository.bindRequest(any(), any(), any())).thenThrow(new DataAccessResourceFailureException("down"));
        messages.search(request(body, "search.reply", Map.of()));
        assertFailure(mode, "ERR_SOURCE_UNAVAILABLE");
        doReturn(false).when(repository).bindRequest(any(), any(), any());
        messages.search(request(body, "search.reply", Map.of()));
        assertFailure(mode, "ERR_IDEMPOTENCY_CONFLICT");
        when(repository.bindRequest(any(), any(), any())).thenReturn(true);
        messages.search(request("{\"matchMode\":\"" + mode + "\",\"limit\":\"many\"}", "search.reply", Map.of()));
        assertFailure(mode, "ERR_INVALID_REQUEST");
        when(repository.market("JP", "JP-TYO")).thenReturn(Optional.empty());
        messages.search(request(body, "search.reply", Map.of()));
        assertFailure(mode, "ERR_INVALID_LOCATION");
        when(repository.market("JP", "JP-TYO")).thenReturn(Optional.of(new Market("JP", "JP-TYO", "Tokyo", "Asia/Tokyo")));
        messages.search(request(body.replace("\"limit\":10", "\"limit\":10,\"cursor\":\"invalid\""), "search.reply", Map.of()));
        assertFailure(mode, "ERR_INVALID_CURSOR");
    }

    @ParameterizedTest
    @ValueSource(strings = {"{\"city\":\"Tokyo\"}", "{\"matchMode\":\"FUZZY\"}", "{\"matchMode\":1}", "[]", "null", "not json"})
    void aFailureNamesNoModeItDoesNotKnow(String value) throws Exception {
        when(repository.bindRequest(any(), any(), any())).thenThrow(new DataAccessResourceFailureException("down"));
        messages.search(request(value, "search.reply", Map.of()));
        assertFailure(null, "ERR_SOURCE_UNAVAILABLE");
    }

    private void assertFailure(String mode, String code) {
        JsonNode reply = reply();
        assertEquals("FAILURE", reply.path("status").asString());
        assertEquals(code, reply.path("error").path("errorCode").asString());
        assertEquals(mode, reply.path("matchMode").stringValue(null));
        assertTrue(reply.path("items").isArray() && reply.path("items").isEmpty());
        assertTrue(reply.path("nextCursor").isNull());
        assertFalse(reply.path("hasMore").asBoolean());
        clearInvocations(kafka);
    }

    @Test void aReusedKeyIsAConflictAndSearchesNothing() throws Exception {
        when(repository.bindRequest(any(), any(), any())).thenReturn(false);
        messages.search(request(SEARCH, "search.reply", Map.of()));
        assertEquals("ERR_IDEMPOTENCY_CONFLICT", reply().path("error").path("errorCode").asString());
        verify(repository, never()).listings(any(), any(), any(), any(), any(), any());
        clearInvocations(kafka);
        messages.rooms(request("{\"providerId\":\"p\"}", "rooms.reply", Map.of()));
        assertEquals("ERR_IDEMPOTENCY_CONFLICT", reply().path("error").path("errorCode").asString());
        verify(repository, never()).countriesForProvider(any());
    }

    static List<Map<String, String>> badHeaders() {
        return List.of(Map.of("correlationId", "x"), Map.of("correlationId", ""), Map.of("idempotencyKey", "short"),
                Map.of("idempotencyKey", "k".repeat(129)), Map.of("replyTo", "someone.else"), Map.of("sentAt", "today"), Map.of("sentAt", ""));
    }

    /** Thrown on, so the listener retries a few times and then moves the message to the dead letter topic. */
    @ParameterizedTest @MethodSource("badHeaders")
    void aRequestWithBadHeadersIsNeverAnswered(Map<String, String> headers) {
        assertThrows(RuntimeException.class, () -> messages.search(request(SEARCH, "search.reply", headers)));
        verifyNoInteractions(kafka, repository);
    }

    @ParameterizedTest @ValueSource(strings = {"null", "{}", "{\"providerId\":\" \"}", "nope"})
    void aRoomsRequestWithoutAProviderIsNotAnswered(String value) {
        assertThrows(RuntimeException.class, () -> messages.rooms(request(value, "rooms.reply", Map.of())));
        verifyNoInteractions(kafka);
    }

    @Test void anOutageIsNeverAnEmptyResult() throws Exception {
        when(repository.listings(any(), any(), any(), any(), any(), any())).thenThrow(new DataAccessResourceFailureException("down"));
        messages.search(request(SEARCH, "search.reply", Map.of()));
        JsonNode reply = reply();
        assertEquals("FAILURE", reply.path("status").asString());
        assertEquals("ERR_SOURCE_UNAVAILABLE", reply.path("error").path("errorCode").asString());
        assertEquals("ERR_SOURCE_UNAVAILABLE", service.rooms(new RoomsRequest("p", null, null, null, null)).error().errorCode());
    }

    static List<SearchRequest> badSearches() {
        LocalDate day = LocalDate.of(2027, 1, 1);
        return List.of(
                new SearchRequest(null, null, null, "JP", "JP-TYO", null, null, null, null, null, null, null, null, null, 10),
                new SearchRequest(null, null, "T", "jp", "JP-TYO", null, null, null, null, null, null, null, null, null, 10),
                new SearchRequest(null, null, "T", "JP", "TYO", null, null, null, null, null, null, null, null, null, 10),
                new SearchRequest("FUZZY", null, "T", "JP", "JP-TYO", null, null, null, null, null, null, null, null, null, 10),
                new SearchRequest(null, "q".repeat(129), "T", "JP", "JP-TYO", null, null, null, null, null, null, null, null, null, 10),
                new SearchRequest(null, null, "T", "JP", "JP-TYO", null, null, null, null, null, null, null, null, null, null),
                new SearchRequest(null, null, "T", "JP", "JP-TYO", null, null, null, null, null, null, null, null, null, 0),
                new SearchRequest(null, null, "T", "JP", "JP-TYO", null, null, null, null, null, null, null, null, null, 51),
                new SearchRequest(null, null, "T", "JP", "JP-TYO", List.of("SOFA"), null, null, null, null, null, null, null, null, 10),
                new SearchRequest(null, null, "T", "JP", "JP-TYO", null, List.of("HOTEL", "HOTEL"), null, null, null, null, null, null, null, 10),
                new SearchRequest(null, null, "T", "JP", "JP-TYO", null, null, List.of("POOL"), null, null, null, null, null, null, 10),
                new SearchRequest(null, null, "T", "JP", "JP-TYO", null, null, null, day, null, null, null, null, null, 10),
                new SearchRequest(null, null, "T", "JP", "JP-TYO", null, null, null, day, day, null, null, null, null, 10),
                new SearchRequest(null, null, "T", "JP", "JP-TYO", null, null, null, day, day.plusDays(31), null, null, null, null, 10),
                new SearchRequest(null, null, "T", "JP", "JP-TYO", null, null, null, null, null, 0, null, null, null, 10),
                new SearchRequest(null, null, "T", "JP", "JP-TYO", null, null, null, null, null, 1, 0, null, null, 10),
                new SearchRequest(null, null, "T", "JP", "JP-TYO", null, null, null, null, null, 1, 1, -1, null, 10),
                new SearchRequest(null, null, "T", "JP", "JP-TYO", null, null, null, null, null, 4, 2, 1, null, 10));
    }

    @ParameterizedTest @MethodSource("badSearches")
    void aSearchOutsideTheRulesIsRefusedWithoutReadingAnything(SearchRequest request) {
        assertEquals("ERR_INVALID_REQUEST", service.search(request).error().errorCode());
        verifyNoInteractions(repository);
    }

    @Test void nothingAtAllIsRefused() {
        assertEquals("ERR_INVALID_REQUEST", service.search(null).error().errorCode());
        assertEquals("ERR_INVALID_REQUEST", service.rooms(null).error().errorCode());
        for (var bad : List.of(new RoomsRequest(" ", null, null, null, null), new RoomsRequest("p".repeat(65), null, null, null, null),
                new RoomsRequest("p", " ", null, null, null), new RoomsRequest("p", "r".repeat(65), null, null, null), new RoomsRequest("p", null, null, null, 0)))
            assertEquals("ERR_INVALID_REQUEST", service.rooms(bad).error().errorCode());
    }

    @ParameterizedTest @ValueSource(strings = {"", "%%%", "bm90LW91cnM", "AAAA"})
    void aCursorThatIsNotOursIsRefused(String cursor) {
        var request = new SearchRequest(null, null, "T", "JP", "JP-TYO", null, null, null, null, null, null, null, null, cursor, 10);
        assertEquals("ERR_INVALID_CURSOR", service.search(request).error().errorCode());
        verify(repository, never()).listings(any(), any(), any(), any(), any(), any());
    }

    @Test void pricesAreConvertedToDollars() {
        var prices = new UsdPrices(BigDecimal.valueOf(150), BigDecimal.valueOf(1400));
        assertEquals(new BigDecimal("100.00"), prices.convert(new BigDecimal("15000"), "JPY"));
        assertEquals(new BigDecimal("0.71"), prices.convert(new BigDecimal("1000"), "KRW"));
        assertEquals(new BigDecimal("10.00"), prices.convert(BigDecimal.TEN, "USD"));
        assertThrows(DataAccessResourceFailureException.class, () -> prices.convert(BigDecimal.TEN, "VND"));
    }

    @Test
    void roomsAreCountedWithoutOverflowing() {
        when(repository.listings("JP", "JP-TYO", null, null, null, null))
                .thenReturn(List.of(listing(Integer.MAX_VALUE, Integer.MAX_VALUE), listing(1, 1)));
        var request = new SearchRequest(null, null, "T", "JP", "JP-TYO", null, null, null, null, null, null, null, null, null, 10);
        assertTrue(service.search(request).items().getFirst().totalAvailableRooms() > 0);
    }

    @Test
    void anOutageAtTheFirstStepIsAnsweredToo() {
        when(repository.bindRequest(any(), any(), any())).thenThrow(new DataAccessResourceFailureException("down"));
        assertDoesNotThrow(() -> messages.search(request(SEARCH, "search.reply", Map.of())));
        assertEquals("ERR_SOURCE_UNAVAILABLE", reply().path("error").path("errorCode").asString());
        reset(kafka);
        when(kafka.send(any(ProducerRecord.class))).thenReturn(CompletableFuture.completedFuture(null));
        assertDoesNotThrow(() -> messages.rooms(request("{\"providerId\":\"p\"}", "rooms.reply", Map.of())));
        JsonNode rooms = reply();
        assertEquals("ERR_SOURCE_UNAVAILABLE", rooms.path("error").path("errorCode").asString());
        assertEquals("p", rooms.path("providerId").asString());
    }
}
