package squad10.group20.providerproperty.controller;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import squad10.group20.providerproperty.dto.Catalogue.Branch;
import squad10.group20.providerproperty.dto.PropertyMessages.Listing;
import squad10.group20.providerproperty.dto.PropertyMessages.Market;
import squad10.group20.providerproperty.repository.PropertyRepository;
import squad10.group20.providerproperty.service.CatalogueService;
import squad10.group20.providerproperty.service.UsdPrices;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class EventSuggestionsTest {
    private final PropertyRepository property = mock(PropertyRepository.class);
    private final CatalogueService catalogue = mock(CatalogueService.class);
    private final RoomRatingsController ratings = mock(RoomRatingsController.class);
    private final EventSuggestions events = new EventSuggestions(property, catalogue, ratings,
            new UsdPrices(new BigDecimal("150"), new BigDecimal("1350")));
    private final LocalDate start = LocalDate.of(2027, 1, 10);
    private final Instant beforeStart = Instant.parse("2027-01-09T01:00:00Z");

    @Test void ranksHighestRatedProvidersWithStockForEveryNight() {
        var event = request("KR", start.plusDays(2));
        when(property.market("KR", "KR-SEL")).thenReturn(Optional.of(new Market("KR", "KR-SEL", "Seoul", "Asia/Seoul")));
        when(property.listings("KR", "KR-SEL", null, null, start, start.plusDays(2))).thenReturn(List.of(
                room("b", 2), room("a", 3), room("sold-out", 0), room("c", 1), room("unrated", 1)));
        when(ratings.ratings(List.of("b", "a", "c", "unrated"))).thenReturn(List.of(
                stats("b", 4.8), stats("a", 4.8), stats("c", 3.9), stats("unrated", null)));
        when(catalogue.branch("KR", "a", "a")).thenReturn(new Branch("a", "First hotel", "Street", "KR-SEL", "USD"));
        when(catalogue.branch("KR", "b", "b")).thenReturn(new Branch("b", "Second hotel", "Street", "KR-SEL", "USD"));

        var reply = events.rank(event, beforeStart);
        assertEquals("SUCCESS", reply.status());
        assertEquals(List.of("a", "b"), reply.topProviders().stream().map(EventSuggestions.Suggestion::providerId).toList());
        assertEquals("First hotel", reply.topProviders().getFirst().name());
        assertEquals(new BigDecimal("60.00"), reply.topProviders().getFirst().pricePerNight());
        assertEquals(3, reply.topProviders().getFirst().availableRooms());
        verify(ratings).ratings(List.of("b", "a", "c", "unrated"));
        verifyNoMoreInteractions(ratings);
    }

    @Test void aSingleDayUsesOneNightAndAnOutageNeverBecomesAnEmptySuccess() {
        var event = request("KR", start);
        when(property.market("KR", "KR-SEL")).thenReturn(Optional.of(new Market("KR", "KR-SEL", "Seoul", "Asia/Seoul")));
        when(property.listings("KR", "KR-SEL", null, null, start, start.plusDays(1))).thenReturn(List.of(room("a", 1)));
        when(ratings.ratings(List.of("a"))).thenThrow(new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE))
                .thenReturn(List.of(stats("a", null)));
        when(catalogue.branch("KR", "a", "a")).thenReturn(new Branch("a", "Hotel", "Street", "KR-SEL", "USD"));
        assertThrows(ResponseStatusException.class, () -> events.rank(event, beforeStart));
        var reply = events.rank(event, beforeStart);
        assertEquals("SUCCESS", reply.status());
        assertNull(reply.topProviders().getFirst().overallRating());
    }

    @Test void mismatchedMarketDoesNotProbeAnyShard() {
        assertEquals("INVALID_LOCATION", events.rank(request("JP", start)).status());
        verifyNoInteractions(property, ratings, catalogue);
    }

    @Test void ongoingEventStartsAvailabilityOnTheMarketLocalDate() {
        var end = start.plusDays(3);
        var todayInSeoul = start.plusDays(1);
        var event = request("KR", end);
        when(property.market("KR", "KR-SEL")).thenReturn(Optional.of(new Market("KR", "KR-SEL", "Seoul", "Asia/Seoul")));
        when(property.listings("KR", "KR-SEL", null, null, todayInSeoul, end)).thenReturn(List.of(room("a", 1)));
        when(ratings.ratings(List.of("a"))).thenReturn(List.of(stats("a", 4.8)));
        when(catalogue.branch("KR", "a", "a")).thenReturn(new Branch("a", "Hotel", "Street", "KR-SEL", "USD"));

        var reply = events.rank(event, Instant.parse("2027-01-10T16:00:00Z"));
        assertEquals("SUCCESS", reply.status());
        assertEquals("Festival", reply.eventName());
        assertEquals(start, reply.eventStartDate());
        assertEquals(end, reply.eventEndDate());
        verify(property).listings("KR", "KR-SEL", null, null, todayInSeoul, end);
        verify(property, never()).listings("KR", "KR-SEL", null, null, start, end);
    }

    private EventSuggestions.Request request(String country, LocalDate end) {
        return new EventSuggestions.Request("favorite", "event", "Festival", "Seoul", country, "KR-SEL", start, end);
    }

    private static Listing room(String id, int available) {
        return new Listing(id, "Provider " + id, "HOTEL", null, id, "Street", "KR-SEL", id, "Double",
                "DOUBLE_BED", 3, available, 2, new BigDecimal("60"), "USD", List.of(), List.of(), null);
    }

    private static RoomRatingsController.Stats stats(String id, Double rating) {
        return new RoomRatingsController.Stats(id, rating, rating == null ? 0 : 1, List.of());
    }
}
