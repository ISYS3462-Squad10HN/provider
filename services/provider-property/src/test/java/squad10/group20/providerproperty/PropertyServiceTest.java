package squad10.group20.providerproperty;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import squad10.group20.providerproperty.dto.PropertyMessages.*;
import squad10.group20.providerproperty.repository.PropertyRepository;
import squad10.group20.providerproperty.service.PropertyServiceImpl;
import squad10.group20.providerproperty.service.UsdPrices;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PropertyServiceTest {
    private final PropertyRepository repository = mock(PropertyRepository.class);
    private final PropertyServiceImpl service = new PropertyServiceImpl(repository, new UsdPrices(new BigDecimal("150"), new BigDecimal("1350")));
    private final Market market = new Market("JP", "JP-TYO", "Tokyo", "Asia/Tokyo");

    private SearchRequest request(String mode, String cursor) {
        return new SearchRequest(mode, null, "Tokyo", "JP", "JP-TYO", List.of("DOUBLE_BED"),
                List.of(), List.of("FREE_WIFI", "KITCHEN"), null, null, 1, 2, 0, cursor, 1);
    }

    private Listing room(String provider, String room, String type, List<String> amenities) {
        return new Listing(provider, provider, "HOTEL", null, "branch", null, "JP-TYO", room,
                room, type, 2, 2, 2, new BigDecimal("49.00"), "USD", amenities, List.of(), null);
    }

    @Test void exactFiltersBeforePaginationAndRejectsChangedCursor() {
        when(repository.market("JP", "JP-TYO")).thenReturn(Optional.of(market));
        when(repository.listings("JP", "JP-TYO", null, null, null, null)).thenReturn(List.of(
                room("A", "1", "DOUBLE_BED", List.of("FREE_WIFI")),
                room("A", "2", "SINGLE_TWIN_BED", List.of("KITCHEN")),
                room("B", "3", "DOUBLE_BED", List.of("FREE_WIFI", "KITCHEN")),
                room("C", "4", "DOUBLE_BED", List.of("FREE_WIFI", "KITCHEN"))));
        var first = service.search(request("EXACT", null));
        assertEquals("B", first.items().getFirst().providerId());
        assertTrue(first.hasMore());
        var second = service.search(request("EXACT", first.nextCursor()));
        assertEquals("C", second.items().getFirst().providerId());
        assertFalse(second.hasMore());
        assertEquals("ERR_INVALID_CURSOR", service.search(request(null, first.nextCursor())).error().errorCode());
        assertEquals("B", service.search(request(null, null)).items().getFirst().providerId());
        verify(repository, never()).listings(eq("KR"), any(), any(), any(), any(), any());
    }

    private SearchRequest fullText(String query, String cursor, List<String> types, List<String> amenities) {
        return new SearchRequest("FULL_TEXT_V1", query, "Tokyo", "JP", "JP-TYO", types,
                List.of(), amenities, null, null, 1, 2, 0, cursor, 1);
    }

    @Test void mismatchedMarketNeverQueriesTheDirectoryOrShards() {
        var bad = new SearchRequest("EXACT", null, "Seoul", "JP", "KR-SEL",
                null, null, null, null, null, null, null, null, null, 10);
        assertEquals("ERR_INVALID_LOCATION", service.search(bad).error().errorCode());
        verifyNoInteractions(repository);
    }

    @Test void aSelectedShardFailureNeverReturnsAnEmptySuccessOrQueriesAnotherShard() {
        when(repository.market("JP", "JP-TYO")).thenReturn(Optional.of(market));
        when(repository.listings("JP", "JP-TYO", null, null, null, null))
                .thenThrow(new DataAccessResourceFailureException("JP down"));
        var reply = service.search(request("EXACT", null));
        assertEquals("FAILURE", reply.status());
        assertEquals("ERR_SOURCE_UNAVAILABLE", reply.error().errorCode());
        assertTrue(reply.items().isEmpty());
        verify(repository).market("JP", "JP-TYO");
        verify(repository).listings("JP", "JP-TYO", null, null, null, null);
        verifyNoMoreInteractions(repository);
    }

    @Test void inventoryTotalNeverWrapsNegative() {
        when(repository.market("JP", "JP-TYO")).thenReturn(Optional.of(market));
        var listings = java.util.stream.Stream.of("room-1", "room-2").map(id ->
                new Listing("A", "A", "HOTEL", null, "branch", null, "JP-TYO", id, id, "DOUBLE_BED",
                        Integer.MAX_VALUE, Integer.MAX_VALUE, 2, BigDecimal.TEN, "USD",
                        List.of("FREE_WIFI", "KITCHEN"), List.of(), null)).toList();
        when(repository.listings("JP", "JP-TYO", null, null, null, null)).thenReturn(listings);
        assertEquals(Integer.MAX_VALUE, service.search(request("EXACT", null)).items().getFirst().totalAvailableRooms());
    }

    @Test void fullTextRanksEligibleRoomsAndBindsNormalizedQuery() {
        when(repository.market("JP", "JP-TYO")).thenReturn(Optional.of(market));
        when(repository.listings("JP", "JP-TYO", null, null, null, null)).thenReturn(List.of(
                room("A", "Cedar Suite", "SINGLE_TWIN_BED", List.of("FREE_WIFI")),
                room("B", "Maple View", "DOUBLE_BED", List.of("FREE_WIFI")),
                room("C", "Courtyard", "DOUBLE_BED", List.of())));
        var query = "Single Bed, Free Wi-Fi / WiFi";
        var first = service.search(fullText(query, null, List.of(), List.of()));
        assertEquals("FULL_TEXT_V1", first.matchMode());
        assertEquals("A", first.items().getFirst().providerId());
        var second = service.search(fullText("Twin wifi", first.nextCursor(), List.of(), List.of()));
        assertEquals("B", second.items().getFirst().providerId());
        assertEquals("ERR_INVALID_CURSOR", service.search(fullText("!!!", first.nextCursor(), List.of(), List.of())).error().errorCode());
        assertTrue(service.search(fullText("!!!", null, List.of(), List.of())).items().isEmpty());
        assertTrue(service.search(fullText("Ced", null, List.of(), List.of())).items().isEmpty());
        assertEquals("A", service.search(fullText(null, null, List.of("SINGLE_TWIN_BED"), List.of("FREE_WIFI")))
                .items().getFirst().providerId());
        assertTrue(service.search(fullText("Maple View", null, List.of("SINGLE_TWIN_BED"), List.of())).items().isEmpty());
    }

    @Test void invalidMarketAndUnavailableAreDistinct() {
        when(repository.market("JP", "JP-TYO")).thenReturn(Optional.empty());
        assertEquals("ERR_INVALID_LOCATION", service.search(request("EXACT", null)).error().errorCode());
        when(repository.market("JP", "JP-TYO")).thenThrow(new DataAccessResourceFailureException("down"));
        var result = service.search(request("EXACT", null));
        assertEquals("EXACT", result.matchMode());
        assertEquals("ERR_SOURCE_UNAVAILABLE", result.error().errorCode());
    }

    @Test void staysAllowThirtyNightsButRejectThirtyOne() {
        var start = java.time.LocalDate.of(2027, 1, 1);
        var valid = new RoomsRequest("P", null, start, start.plusDays(30), 1, null);
        var invalid = new RoomsRequest("P", null, start, start.plusDays(31), 1, null);
        assertEquals("NOT_FOUND", service.rooms(valid).status());
        assertEquals("ERR_INVALID_REQUEST", service.rooms(invalid).error().errorCode());
    }

    @Test void ratesMustBePositive() {
        assertThrows(IllegalArgumentException.class, () -> new UsdPrices(BigDecimal.ZERO, BigDecimal.ONE));
        assertThrows(IllegalArgumentException.class, () -> new UsdPrices(BigDecimal.ONE, BigDecimal.ONE.negate()));
    }

    @Test void roomLookupUsesOnlyRegisteredCountries() {
        when(repository.countriesForProvider("P")).thenReturn(List.of("JP"));
        when(repository.listings("JP", null, "P", "R", null, null))
                .thenReturn(List.of(room("P", "R", "DOUBLE_BED", List.of())));
        var reply = service.rooms(new RoomsRequest("P", "R", null, null, 1, null));
        assertEquals("branch", reply.rooms().getFirst().branchId());
        assertEquals("R", reply.rooms().getFirst().roomId());
    }
    @Test void roomDetailsAndListingsStayInTheRequestedMarket() {
        var in = java.time.LocalDate.of(2027, 1, 1);
        var out = in.plusDays(1);
        when(repository.market("JP", "JP-TYO")).thenReturn(Optional.of(market));
        when(repository.market("KR", "KR-SEL")).thenReturn(Optional.of(
                new Market("KR", "KR-SEL", "Seoul", "Asia/Seoul")));
        var soldOut = new Listing("P", "Hotel", "HOTEL", null, "B", null, "JP-TYO", "R", "Twin",
                "SINGLE_TWIN_BED", 2, 0, 2, new BigDecimal("80"), "USD", List.of(), List.of(), null);
        when(repository.listings("JP", "JP-TYO", "P", "R", in, out)).thenReturn(List.of(soldOut));
        when(repository.listings("JP", "JP-TYO", "P", null, in, out)).thenReturn(List.of(soldOut));

        var detail = service.rooms(new RoomsRequest("P", "R", in, out, null, "JP-TYO"));
        assertEquals("JP-TYO", detail.cityCode());
        assertEquals(0, detail.rooms().getFirst().availableQuantity());
        assertTrue(service.rooms(new RoomsRequest("P", null, in, out, 1, "JP-TYO")).rooms().isEmpty());
        var wrongCity = service.rooms(new RoomsRequest("P", "R", in, out, null, "KR-SEL"));
        assertEquals("NOT_FOUND", wrongCity.status());
        assertEquals("KR-SEL", wrongCity.cityCode());
        verify(repository, never()).countriesForProvider(any());
    }

}
