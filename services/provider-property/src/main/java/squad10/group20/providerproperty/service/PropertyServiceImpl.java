package squad10.group20.providerproperty.service;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;
import squad10.group20.providerproperty.dto.PropertyMessages.*;
import squad10.group20.providerproperty.dto.PropertyMessages.Error;
import squad10.group20.providerproperty.repository.PropertyRepository;

@Service
public class PropertyServiceImpl implements PropertyService {
    private static final Set<String> TYPES = Set.of("BUNK_BED", "SINGLE_TWIN_BED", "DOUBLE_BED");
    private static final Set<String> CATEGORIES = Set.of("RESORT", "HOTEL", "MOTEL_HOSTEL", "HOMESTAY");
    private static final Set<String> AMENITIES = Set.of("FREE_WIFI", "KITCHEN", "WASHING_MACHINE", "PETS_ALLOWED");
    private final PropertyRepository repository;
    private final UsdPrices prices;

    public PropertyServiceImpl(PropertyRepository repository, UsdPrices prices) {
        this.repository = repository;
        this.prices = prices;
    }

    @Override
    public boolean bindRequest(String operation, String key, String payload) {
        return repository.bindRequest(operation, key, hash(payload));
    }

    @Override
    public SearchReply search(SearchRequest r) {
        String mode = r == null ? null : SearchRequest.recognizedMode(r.matchMode());
        if (!validSearch(r)) return failure(mode, "ERR_INVALID_REQUEST", "Invalid search criteria.");
        if (!r.cityCode().startsWith(r.country() + "-"))
            return failure(mode, "ERR_INVALID_LOCATION", "Unknown or mismatched market.");
        try {
            var market = repository.market(r.country(), r.cityCode());
            if (market.isEmpty()) return failure(mode, "ERR_INVALID_LOCATION", "Unknown or mismatched market.");
            var fullTextListings = "FULL_TEXT_V1".equals(mode)
                    ? repository.listings(r.country(), r.cityCode(), null, null, r.checkInDate(), r.checkOutDate())
                    : null;
            var full = fullTextListings == null ? null : FullTextQuery.parse(r.q(), fullTextListings.stream()
                    .filter(listing -> eligible(listing, r) && explicitFilters(listing, r)).toList());
            String scope = scope(r,full);
            String after = null;
            if (r.cursor() != null) {
                after = decodeCursor(r.cursor(), scope);
                if (after == null) return failure(mode, "ERR_INVALID_CURSOR", "Search cursor is invalid.");
            }
            if (full!=null && full.punctuationOnly()) {
                if (after!=null) return failure(mode,"ERR_INVALID_CURSOR","Search cursor is no longer valid.");
                return new SearchReply(mode,"SUCCESS",List.of(),null,false,null);
            }
            String term = r.q() == null ? "" : r.q().trim();
            Map<String, Integer> keywords = mode == null && !term.isEmpty()
                    ? repository.keywordScores(r.country(), r.cityCode(), term) : Map.of();
            var grouped = new LinkedHashMap<String, List<Listing>>();
            var providerHits = new java.util.HashMap<String,Set<String>>();
            var listings = fullTextListings == null
                    ? repository.listings(r.country(), r.cityCode(), null, null, r.checkInDate(), r.checkOutDate())
                    : fullTextListings;
            var eligible = listings.stream().filter(l -> eligible(l,r));
            if (full==null) {
                eligible.filter(l -> matches(l,r,keywords))
                        .sorted(Comparator.comparingInt((Listing l) -> score(l,r,keywords)).reversed()
                                .thenComparing(l -> lower(l.providerName())).thenComparing(Listing::providerId))
                        .forEach(l -> grouped.computeIfAbsent(l.providerId(),ignored -> new ArrayList<>()).add(l));
            } else {
                eligible.filter(l -> explicitFilters(l,r)).forEach(l -> {
                    var hits = full.phrases().isEmpty() ? Set.<String>of() : full.hits(l);
                    if (full.phrases().isEmpty() || !hits.isEmpty()) {
                        grouped.computeIfAbsent(l.providerId(),ignored -> new ArrayList<>()).add(l);
                        providerHits.computeIfAbsent(l.providerId(),ignored -> new java.util.HashSet<>()).addAll(hits);
                    }
                });
            }
            List<String> ids = new ArrayList<>(grouped.keySet());
            if (full!=null) ids.sort(Comparator.<String>comparingInt(id -> providerHits.get(id).size()).reversed()
                    .thenComparing(Comparator.naturalOrder()));
            int start = 0;
            if (after != null) {
                int index = ids.indexOf(after);
                if (index < 0) return failure(mode, "ERR_INVALID_CURSOR", "Search cursor is no longer valid.");
                start = index + 1;
            }
            int end = Math.min(start + r.limit(), ids.size());
            List<ProviderSummary> items = new ArrayList<>();
            for (String id : ids.subList(start, end)) {
                List<Listing> rooms = grouped.get(id);
                Listing first = rooms.getFirst();
                List<String> types = rooms.stream().map(Listing::roomType).distinct().sorted().toList();
                List<String> amenities = rooms.stream().flatMap(l -> l.amenities().stream()).distinct().sorted().toList();
                long available = rooms.stream().mapToLong(Listing::availableQuantity).sum();
                int quantity = (int) Math.min(available, Integer.MAX_VALUE);
                BigDecimal price = rooms.stream().map(l -> prices.convert(l.price(), l.currency()))
                        .min(BigDecimal::compareTo).orElseThrow();
                items.add(new ProviderSummary(id, first.providerName(), first.category(), first.logoUrl(),
                        market.get().name(), r.country(), r.cityCode(), types, amenities, quantity, price));
            }
            boolean more = end < ids.size();
            String next = more ? encodeCursor(ids.get(end - 1), scope) : null;
            return new SearchReply(mode, "SUCCESS", items, next, more, null);
        } catch (DataAccessException exception) {
            return failure(mode, "ERR_SOURCE_UNAVAILABLE", "Property data is temporarily unavailable.");
        }
    }

    @Override
    public RoomsReply rooms(RoomsRequest r) {
        String city = r == null ? null : r.cityCode();
        if (city != null && !city.matches("[A-Z]{2}-[A-Z]{3}")) {
            return new RoomsReply("FAILURE", r.providerId(), null, null, List.of(),
                    new Error("ERR_INVALID_REQUEST", "Invalid room request."), null);
        }
        if (r == null || r.providerId() == null || r.providerId().isBlank() || r.providerId().length() > 64
                || (r.roomId() != null && (r.roomId().isBlank() || r.roomId().length() > 64))
                || !validDates(r.checkInDate(), r.checkOutDate())
                || (r.roomQuantity() != null && r.roomQuantity() < 1)) {
            return roomsFailure(r, "FAILURE", "ERR_INVALID_REQUEST", "Invalid room request.");
        }
        try {
            List<String> countries;
            if (city == null) {
                countries = repository.countriesForProvider(r.providerId());
            } else {
                String country = city.substring(0, 2);
                if (repository.market(country, city).isEmpty())
                    return roomsFailure(r, "FAILURE", "ERR_INVALID_LOCATION", "Unknown market.");
                countries = List.of(country);
            }
            List<Listing> listings = countries.stream()
                    .flatMap(country -> repository.listings(country, city, r.providerId(), r.roomId(),
                            r.checkInDate(), r.checkOutDate()).stream()).toList();
            if (listings.isEmpty()) {
                return roomsFailure(r, "NOT_FOUND", "ERR_ROOM_NOT_FOUND", "Provider or room not found.");
            }
            Listing first = listings.getFirst();
            int quantity = r.roomQuantity() == null ? 1 : r.roomQuantity();
            // A direct city-scoped detail can show a sold-out room with zero availability.
            boolean detail = city != null && r.roomId() != null && r.roomQuantity() == null;
            List<Room> rooms = listings.stream().filter(l -> detail || l.availableQuantity() >= quantity)
                    .sorted(Comparator.comparing(Listing::roomId))
                    .map(l -> new Room(l.roomId(), l.branchId(), l.address(), l.roomName(), l.roomType(),
                            l.availableQuantity(), prices.convert(l.price(), l.currency()), l.amenities(), l.photos().stream().map(Photo::url).toList(), l.policy())).toList();
            return new RoomsReply("SUCCESS", r.providerId(), first.providerName(), first.category(), rooms, null, city);
        } catch (DataAccessException | IllegalArgumentException exception) {
            return roomsFailure(r, "FAILURE", "ERR_SOURCE_UNAVAILABLE", "Property data is temporarily unavailable.");
        }
    }

    @Override
    public ProviderDetail providerDetail(String providerId, String city, LocalDate checkIn, LocalDate checkOut,
            int adults, int children, int rooms) {
        long guests = (long) adults + children;
        if (providerId.isBlank() || providerId.length() > 64 || !city.matches("[A-Z]{2}-[A-Z]{3}")
                || checkIn == null || !validDates(checkIn, checkOut)
                || adults < 1 || children < 0 || rooms < 1 || rooms > guests)
            throw new CatalogueException(CatalogueException.Kind.INVALID, "Invalid provider room request.");
        String country = city.substring(0, 2);
        var market = repository.market(country, city).orElseThrow(() ->
                new CatalogueException(CatalogueException.Kind.MISSING, "Unknown market."));
        var listings = repository.listings(country, city, providerId, null, checkIn, checkOut);
        if (listings.isEmpty())
            throw new CatalogueException(CatalogueException.Kind.MISSING, "Provider has no listings in this city.");
        var provider = listings.getFirst();
        var available = listings.stream().filter(l -> fitsStay(l, rooms, guests))
                .sorted(Comparator.comparing(Listing::roomId))
                .map(l -> new AvailableRoom(l.roomId(), l.roomName(), l.roomType(), l.amenities(),
                        l.availableQuantity(), l.listedQuantity(), prices.convert(l.price(), l.currency()),
                        "USD", l.photos(), l.address())).toList();
        return new ProviderDetail(provider.providerId(), provider.providerName(), provider.category(),
                provider.logoUrl(), market.name(), country, available);
    }

    private boolean validSearch(SearchRequest r) {
        return r != null && r.city() != null && r.city().length() <= 100 && r.country() != null
                && r.country().matches("[A-Z]{2}") && r.cityCode() != null
                && r.cityCode().matches("[A-Z]{2}-[A-Z]{3}")
                && (r.matchMode() == null || SearchRequest.recognizedMode(r.matchMode()) != null)
                && (r.q() == null || r.q().length() <= 128)
                && r.limit() != null && r.limit() >= 1 && r.limit() <= 50
                && validList(r.roomTypes(), TYPES) && validList(r.categories(), CATEGORIES)
                && validList(r.amenities(), AMENITIES) && validDates(r.checkInDate(), r.checkOutDate())
                && (r.roomQuantity() == null || r.roomQuantity() >= 1)
                && (r.adults() == null || r.adults() >= 1) && (r.children() == null || r.children() >= 0)
                && (r.roomQuantity() == null || r.adults() == null
                    || r.roomQuantity() <= (long) r.adults() + (r.children() == null ? 0 : r.children()));
    }

    private boolean validList(List<String> values, Set<String> allowed) {
        return values == null || (values.stream().allMatch(v -> v != null && allowed.contains(v))
                && values.stream().distinct().count() == values.size());
    }

    private boolean validDates(LocalDate in, LocalDate out) {
        return (in == null && out == null) || (in != null && out != null && out.isAfter(in) && ChronoUnit.DAYS.between(in, out) <= 30);
    }

    private boolean eligible(Listing l, SearchRequest r) {
        int quantity = r.roomQuantity() == null ? 1 : r.roomQuantity();
        long guests = (r.adults() == null ? 0L : r.adults()) + (r.children() == null ? 0L : r.children());
        return fitsStay(l, quantity, guests);
    }

    private boolean fitsStay(Listing l, int quantity, long guests) {
        return l.availableQuantity() >= quantity && guests <= (long) l.maxGuests() * quantity;
    }

    private boolean matches(Listing l, SearchRequest r, Map<String, Integer> keywords) {
        String q = lower(r.q() == null ? "" : r.q().trim());
        if ("EXACT".equals(r.matchMode()))
            return (q.isEmpty() || lower(l.providerName()).contains(q)) && explicitFilters(l,r);
        boolean noFilters = q.isEmpty() && empty(r.roomTypes()) && empty(r.categories()) && empty(r.amenities());
        return noFilters || score(l, r, keywords) > 0;
    }

    private boolean explicitFilters(Listing l,SearchRequest r) {
        return (empty(r.roomTypes()) || r.roomTypes().contains(l.roomType()))
                && (empty(r.categories()) || r.categories().contains(l.category()))
                && (empty(r.amenities()) || l.amenities().containsAll(r.amenities()));
    }

    private int score(Listing l, SearchRequest r, Map<String, Integer> keywords) {
        if ("EXACT".equals(r.matchMode())) return 0;
        int score = keywords.getOrDefault(l.roomId(), 0);
        if (score == 0 && r.q() != null && !r.q().isBlank()
                && lower(l.providerName()).contains(lower(r.q().trim()))) score = 1;
        if (!empty(r.roomTypes()) && r.roomTypes().contains(l.roomType())) score++;
        if (!empty(r.categories()) && r.categories().contains(l.category())) score++;
        if (!empty(r.amenities())) {
            for (String amenity : r.amenities()) if (l.amenities().contains(amenity)) score++;
        }
        return score;
    }

    private boolean empty(List<?> list) { return list == null || list.isEmpty(); }
    private String lower(String value) { return value.toLowerCase(Locale.ROOT); }

    private String scope(SearchRequest r, FullTextQuery full) {
        String term = full == null ? lower(r.q() == null ? "" : r.q().trim())
                : full.punctuationOnly() ? "punctuation-only" : "phrases:" + String.join(",",full.phrases());
        return hash(String.join("|", String.valueOf(r.matchMode()), term,
                r.country(), r.cityCode(), sorted(r.roomTypes()), sorted(r.categories()), sorted(r.amenities()),
                String.valueOf(r.checkInDate()), String.valueOf(r.checkOutDate()), String.valueOf(r.roomQuantity()),
                String.valueOf(r.adults()), String.valueOf(r.children()), String.valueOf(r.limit())));
    }

    private String sorted(List<String> values) {
        return values == null ? "" : values.stream().sorted().collect(Collectors.joining(","));
    }

    private String encodeCursor(String id, String scope) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString((scope + ":" + id).getBytes(StandardCharsets.UTF_8));
    }

    private String decodeCursor(String cursor, String scope) {
        try {
            if (cursor.length() > 256) return null;
            String decoded = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8);
            String prefix = scope + ":";
            return decoded.startsWith(prefix) && decoded.length() > prefix.length() ? decoded.substring(prefix.length()) : null;
        } catch (IllegalArgumentException exception) {
            return null;
        }
    }

    private String hash(String text) {
        try {
            return java.util.HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }

    private SearchReply failure(String mode, String code, String message) {
        return new SearchReply(mode, "FAILURE", List.of(), null, false, new Error(code, message));
    }

    private RoomsReply roomsFailure(RoomsRequest request, String status, String code, String message) {
        return new RoomsReply(status, request == null ? null : request.providerId(), null, null, List.of(),
                new Error(code, message), request == null ? null : request.cityCode());
    }
}
