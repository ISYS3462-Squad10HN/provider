package squad10.group20.providerproperty.controller;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import org.springframework.stereotype.Component;
import squad10.group20.providerproperty.dto.PropertyMessages.Listing;
import squad10.group20.providerproperty.repository.PropertyRepository;
import squad10.group20.providerproperty.service.CatalogueService;
import squad10.group20.providerproperty.service.UsdPrices;

@Component
public class EventSuggestions {
    record Request(String favoriteId, String eventId, String eventName, String eventCity,
            String eventCountry, String eventCityCode, LocalDate eventStartDate, LocalDate eventEndDate) {}
    record Suggestion(String providerId, String accommodationProviderName, String name, String type,
            String logoUrl, BigDecimal pricePerNight,
            @JsonInclude(JsonInclude.Include.ALWAYS) Double overallRating, int availableRooms) {}
    record Reply(String favoriteId, String eventId, String eventName, String eventCity, String eventCountry,
            String eventCityCode, LocalDate eventStartDate, LocalDate eventEndDate,
            String status, Instant publishedAt, List<Suggestion> topProviders) {}

    private final PropertyRepository property;
    private final CatalogueService catalogue;
    private final RoomRatingsController ratings;
    private final UsdPrices prices;

    EventSuggestions(PropertyRepository property, CatalogueService catalogue, RoomRatingsController ratings, UsdPrices prices) {
        this.property = property;
        this.catalogue = catalogue;
        this.ratings = ratings;
        this.prices = prices;
    }

    static void validate(Request event, String key) {
        if (event == null || !validId(event.favoriteId()) || !event.favoriteId().equals(key)
                || !validId(event.eventId()) || event.eventName() == null || event.eventName().isBlank()
                || event.eventCity() == null || event.eventCity().isBlank()
                || event.eventCountry() == null || !event.eventCountry().matches("[A-Z]{2}")
                || event.eventCityCode() == null || !event.eventCityCode().matches("[A-Z]{2}-[A-Z]{3}")
                || event.eventStartDate() == null || event.eventEndDate() == null
                || event.eventEndDate().isBefore(event.eventStartDate())) {
            throw new IllegalArgumentException("Invalid event suggestion request.");
        }
    }

    Reply rank(Request event) {
        return rank(event, Instant.now());
    }

    Reply rank(Request event, Instant now) {
        String country = event.eventCountry();
        String city = event.eventCityCode();
        if (!city.startsWith(country + "-")) return reply(event, now, "INVALID_LOCATION", List.of());
        var market = property.market(country, city);
        if (market.isEmpty()) return reply(event, now, "INVALID_LOCATION", List.of());

        LocalDate today = now.atZone(ZoneId.of(market.get().timeZone())).toLocalDate();
        if (today.isAfter(event.eventEndDate())) return reply(event, now, "NO_AVAILABLE_PROVIDERS", List.of());
        LocalDate start = event.eventStartDate().isBefore(today) ? today : event.eventStartDate();
        LocalDate checkout = start.equals(event.eventEndDate()) ? start.plusDays(1) : event.eventEndDate();
        var available = new LinkedHashMap<String, List<Listing>>();
        for (var listing : property.listings(country, city, null, null, start, checkout)) {
            if (listing.availableQuantity() > 0) {
                available.computeIfAbsent(listing.providerId(), ignored -> new ArrayList<>()).add(listing);
            }
        }

        var ids = List.copyOf(available.keySet());
        var scored = new ArrayList<RoomRatingsController.Stats>();
        for (int startIndex = 0; startIndex < ids.size(); startIndex += 50) {
            scored.addAll(ratings.ratings(ids.subList(startIndex, Math.min(startIndex + 50, ids.size()))));
        }
        var top = scored.stream()
                .sorted(Comparator.comparing(RoomRatingsController.Stats::overallRating,
                                Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(RoomRatingsController.Stats::providerId))
                .limit(2).map(stats -> suggestion(country, stats, available.get(stats.providerId()))).toList();
        return reply(event, now, top.isEmpty() ? "NO_AVAILABLE_PROVIDERS" : "SUCCESS", top);
    }

    private Suggestion suggestion(String country, RoomRatingsController.Stats stats, List<Listing> rooms) {
        var cheapest = rooms.stream().min(Comparator.comparing(this::price).thenComparing(Listing::roomId)).orElseThrow();
        var branch = catalogue.branch(country, cheapest.providerId(), cheapest.branchId());
        long quantity = rooms.stream().mapToLong(Listing::availableQuantity).sum();
        return new Suggestion(cheapest.providerId(), cheapest.providerName(), branch.name(), cheapest.category(),
                cheapest.logoUrl(), price(cheapest), stats.overallRating(), (int) Math.min(quantity, Integer.MAX_VALUE));
    }

    private BigDecimal price(Listing room) {
        return prices.convert(room.price(), room.currency());
    }

    private static boolean validId(String value) {
        return value != null && !value.isBlank() && value.length() <= 64;
    }

    private static Reply reply(Request event, Instant now, String status, List<Suggestion> providers) {
        return new Reply(event.favoriteId(), event.eventId(), event.eventName(), event.eventCity(), event.eventCountry(),
                event.eventCityCode(), event.eventStartDate(), event.eventEndDate(), status, now, providers);
    }
}
