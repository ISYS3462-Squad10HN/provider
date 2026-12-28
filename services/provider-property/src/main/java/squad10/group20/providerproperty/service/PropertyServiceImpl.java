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
        String mode = r != null && ("EXACT".equals(r.matchMode()) || "FULL_TEXT_V1".equals(r.matchMode())) ? r.matchMode() : null;
        if (!validSearch(r)) return failure(mode, "ERR_INVALID_REQUEST", "Invalid search criteria.");
        try {
            var market = repository.market(r.country(), r.cityCode());
            if (market.isEmpty()) return failure(mode, "ERR_INVALID_LOCATION", "Unknown or mismatched market.");
            boolean fullText = "FULL_TEXT_V1".equals(r.matchMode());
            String scope = fullText ? null : scope(r, null);
            String after = null;
            if (!fullText && r.cursor() != null) {
                after = decodeCursor(r.cursor(), scope);
                if (after == null) return failure(mode, "ERR_INVALID_CURSOR", "Search cursor is invalid.");
            }
            var grouped = new LinkedHashMap<String, List<Listing>>();
            repository.listings(r.country(), r.cityCode(), null, null, r.checkInDate(), r.checkOutDate()).stream()
                    .filter(l -> eligible(l, r))
                    .filter(l -> "FULL_TEXT_V1".equals(r.matchMode()) ? matchesFullTextFilters(l, r) : matches(l, r))
                    .sorted(Comparator.comparing((Listing l) -> lower(l.providerName())).thenComparing(Listing::providerId))
                    .forEach(l -> grouped.computeIfAbsent(l.providerId(), ignored -> new ArrayList<>()).add(l));
            List<String> ids = new ArrayList<>(grouped.keySet());
            if (fullText) {
                var namePhrases = new java.util.HashSet<String>();
                for (var rooms : grouped.values()) {
                    for (Listing listing : rooms) {
                        addNamePhrase(namePhrases, listing.providerName());
                        addNamePhrase(namePhrases, listing.roomName());
                    }
                }
                FullTextQuery query = fullTextQuery(r.q(), namePhrases);
                scope = scope(r, query);
                if (r.cursor() != null) {
                    after = decodeCursor(r.cursor(), scope);
                    if (after == null) return failure(mode, "ERR_INVALID_CURSOR", "Search cursor is invalid.");
                }
                Map<String, Long> scores = new java.util.HashMap<>();
                for (String id : ids) {
                    var facts = new java.util.HashSet<String>();
                    for (Listing listing : grouped.get(id)) {
                        addNameFacts(facts, listing.providerName());
                        addNameFacts(facts, listing.roomName());
                        addLabelFacts(facts, listing.category());
                        facts.addAll(typeFacts(listing.roomType()));
                        if (listing.amenities().contains("FREE_WIFI")) facts.add("wifi");
                        listing.amenities().forEach(a -> addLabelFacts(facts, a));
                    }
                    scores.put(id, query.terms().stream().filter(facts::contains).count());
                }
                if (query.noMatch() || !query.terms().isEmpty()) ids.removeIf(id -> scores.get(id) == 0);
                ids.sort(Comparator.<String>comparingLong(scores::get).reversed().thenComparing(id -> id));
            }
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
                int quantity = (int) Math.min(Integer.MAX_VALUE, rooms.stream().mapToLong(Listing::availableQuantity).sum());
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
        if (r == null || r.providerId() == null || r.providerId().isBlank() || r.providerId().length() > 64
                || (r.roomId() != null && (r.roomId().isBlank() || r.roomId().length() > 64))
                || !validDates(r.checkInDate(), r.checkOutDate())
                || (r.roomQuantity() != null && r.roomQuantity() < 1)) {
            return roomsFailure(r == null ? null : r.providerId(), "FAILURE", "ERR_INVALID_REQUEST", "Invalid room request.");
        }
        try {
            List<String> countries = repository.countriesForProvider(r.providerId());
            List<Listing> listings = countries.stream()
                    .flatMap(country -> repository.listings(country, null, r.providerId(), r.roomId(),
                            r.checkInDate(), r.checkOutDate()).stream()).toList();
            if (listings.isEmpty()) {
                return roomsFailure(r.providerId(), "NOT_FOUND", "ERR_ROOM_NOT_FOUND", "Provider or room not found.");
            }
            Listing first = listings.getFirst();
            int quantity = r.roomQuantity() == null ? 1 : r.roomQuantity();
            List<Room> rooms = listings.stream().filter(l -> l.availableQuantity() >= quantity)
                    .sorted(Comparator.comparing(Listing::roomId))
                    .map(l -> new Room(l.roomId(), l.branchId(), l.address(), l.roomName(), l.roomType(),
                            l.availableQuantity(), prices.convert(l.price(), l.currency()), l.amenities(), l.images(), l.policy())).toList();
            return new RoomsReply("SUCCESS", r.providerId(), first.providerName(), first.category(), rooms, null);
        } catch (DataAccessException | IllegalArgumentException exception) {
            return roomsFailure(r.providerId(), "FAILURE", "ERR_SOURCE_UNAVAILABLE", "Property data is temporarily unavailable.");
        }
    }

    private boolean validSearch(SearchRequest r) {
        return r != null && (!"FULL_TEXT_V1".equals(r.matchMode()) || "JP".equals(r.country()) || "KR".equals(r.country())) && r.city() != null && r.city().length() <= 100 && r.country() != null
                && r.country().matches("[A-Z]{2}") && r.cityCode() != null
                && r.cityCode().matches("[A-Z]{2}-[A-Z]{3}")
                && (r.matchMode() == null || r.matchMode().equals("EXACT") || r.matchMode().equals("FULL_TEXT_V1"))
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
        return l.availableQuantity() >= quantity && guests <= (long) l.maxGuests() * quantity;
    }

    private boolean matchesFullTextFilters(Listing l, SearchRequest r) {
        return (empty(r.roomTypes()) || r.roomTypes().contains(l.roomType()))
                && (empty(r.categories()) || r.categories().contains(l.category()))
                && (empty(r.amenities()) || l.amenities().containsAll(r.amenities()));
    }

    private static final Map<String, String> PHRASES = Map.ofEntries(
            Map.entry("free wi-fi", "wifi"), Map.entry("free wifi", "wifi"),
            Map.entry("wi-fi", "wifi"), Map.entry("wifi", "wifi"),
            Map.entry("single bed", "twin"), Map.entry("single twin bed", "twin"),
            Map.entry("twin", "twin"));

    private record FullTextQuery(List<String> terms, boolean noMatch) {}

    private List<String> words(String raw) {
        String normalized = java.text.Normalizer.normalize(raw == null ? "" : raw, java.text.Normalizer.Form.NFC)
                .toLowerCase(Locale.ROOT).replace("wi‑fi", "wi-fi");
        return java.util.regex.Pattern.compile("[\\p{L}\\p{M}\\p{N}]+(?:-[\\p{L}\\p{M}\\p{N}]+)*")
                .matcher(normalized).results().map(java.util.regex.MatchResult::group).toList();
    }

    private List<String> canonicalWords(String raw) {
        List<String> words = words(raw);
        var canonical = new ArrayList<String>();
        for (int i = 0; i < words.size();) {
            int end = words.size();
            while (end > i + 1 && !PHRASES.containsKey(String.join(" ", words.subList(i, end)))) end--;
            String phrase = String.join(" ", words.subList(i, end));
            canonical.add(PHRASES.getOrDefault(phrase, phrase));
            i = end;
        }
        return canonical;
    }

    private FullTextQuery fullTextQuery(String raw, Set<String> namePhrases) {
        List<String> words = canonicalWords(raw);
        var terms = new ArrayList<String>();
        for (int i = 0; i < words.size();) {
            int end = words.size();
            while (end > i + 1) {
                String candidate = String.join(" ", words.subList(i, end));
                if (PHRASES.containsKey(candidate) || namePhrases.contains(candidate)) break;
                end--;
            }
            String phrase = String.join(" ", words.subList(i, end));
            terms.add(PHRASES.getOrDefault(phrase, phrase));
            i = end;
        }
        boolean blank = raw == null || raw.codePoints().allMatch(c -> c == 0x09 || c == 0x0a || c == 0x0b || c == 0x0c || c == 0x0d
                || c == 0x20 || c == 0xa0 || c == 0x1680 || (c >= 0x2000 && c <= 0x200a)
                || c == 0x2028 || c == 0x2029 || c == 0x202f || c == 0x205f || c == 0x3000 || c == 0xfeff);
        return new FullTextQuery(terms.stream().distinct().toList(), !blank && terms.isEmpty());
    }

    private void addNameFacts(Set<String> facts, String name) {
        facts.addAll(words(name));
        List<String> canonical = canonicalWords(name);
        facts.addAll(canonical);
        facts.add(String.join(" ", canonical));
    }

    private void addNamePhrase(Set<String> phrases, String name) {
        List<String> words = canonicalWords(name);
        if (words.size() > 1) phrases.add(String.join(" ", words));
    }

    private void addLabelFacts(Set<String> facts, String label) {
        List<String> words = words(label.replace('_', ' '));
        facts.addAll(words);
        facts.add(String.join(" ", words));
    }

    private Set<String> typeFacts(String type) {
        return switch (type) {
            case "SINGLE_TWIN_BED" -> Set.of("twin", "single", "bed");
            case "DOUBLE_BED" -> Set.of("double", "bed");
            case "BUNK_BED" -> Set.of("bunk", "bed");
            default -> Set.of();
        };
    }

    private boolean matches(Listing l, SearchRequest r) {
        String q = lower(r.q() == null ? "" : r.q().trim());
        boolean types = empty(r.roomTypes()) || r.roomTypes().contains(l.roomType());
        boolean categories = empty(r.categories()) || r.categories().contains(l.category());
        boolean amenities = empty(r.amenities()) || l.amenities().containsAll(r.amenities());
        if ("EXACT".equals(r.matchMode())) {
            return (q.isEmpty() || lower(l.providerName()).contains(q)) && types && categories && amenities;
        }
        boolean noFilters = q.isEmpty() && empty(r.roomTypes()) && empty(r.categories()) && empty(r.amenities());
        String text = lower(l.providerName() + " " + l.roomName() + " " + l.roomType() + " " + l.category()
                + " " + String.join(" ", l.amenities())).replace('_', ' ');
        boolean textMatch = !q.isEmpty() && java.util.Arrays.stream(q.split("\\s+")).anyMatch(text::contains);
        return noFilters || textMatch || (!empty(r.roomTypes()) && types)
                || (!empty(r.categories()) && categories)
                || (!empty(r.amenities()) && r.amenities().stream().anyMatch(l.amenities()::contains));
    }

    private boolean empty(List<?> list) { return list == null || list.isEmpty(); }
    private String lower(String value) { return value.toLowerCase(Locale.ROOT); }

    private String scope(SearchRequest r, FullTextQuery fullText) {
        String query = "FULL_TEXT_V1".equals(r.matchMode()) ? fullText.toString()
                : lower(r.q() == null ? "" : r.q().trim());
        return hash(String.join("|", String.valueOf(r.matchMode()), query,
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

    private RoomsReply roomsFailure(String id, String status, String code, String message) {
        return new RoomsReply(status, id, null, null, List.of(), new Error(code, message));
    }
}
