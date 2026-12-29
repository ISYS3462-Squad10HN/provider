package squad10.group20.providerproperty.service;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.net.URI;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import squad10.group20.providerproperty.config.ProviderAccess.Provider;
import squad10.group20.providerproperty.repository.PropertyRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@Service
@ConditionalOnProperty(name = "property.pms.enabled", havingValue = "true")
public class PmsListings {
    public static final String PUBLISH = "pms.listing.publish.request";
    public static final String WITHDRAW = "pms.listing.withdraw.request";
    public static final String PUBLISHED = "pms.listing.publish.response";
    public static final String WITHDRAWN = "pms.listing.withdraw.response";

    public record Publication(@NotBlank @Size(max = 2000) String description,
            @Size(max = 500) String website, @Size(max = 80) String phone) {}
    public record Withdrawal(@NotBlank @Size(max = 500) String reason) {}
    public record RequestStatus(UUID correlationId, long listingVersion, boolean superseded, JsonNode response, String localError) {}

    private static final Logger log = LoggerFactory.getLogger(PmsListings.class);
    private final JdbcTemplate db;
    private final TransactionTemplate transaction;
    private final CatalogueService catalogue;
    private final PropertyRepository property;
    private final UsdPrices prices;
    private final PmsExchange exchange;
    private final ObjectMapper json;
    private final String mediaOrigin;

    public PmsListings(DataSource directory, CatalogueService catalogue, PropertyRepository property,
            UsdPrices prices, PmsExchange exchange, ObjectMapper json, @Value("${property.public-url}") String mediaOrigin) {
        db = new JdbcTemplate(directory);
        transaction = new TransactionTemplate(new DataSourceTransactionManager(directory));
        this.catalogue = catalogue;
        this.property = property;
        this.prices = prices;
        this.exchange = exchange;
        this.json = json;
        this.mediaOrigin = mediaOrigin.replaceAll("/+$", "");
    }

    public RequestStatus publish(String country, Provider owner, String roomId, UUID command, Publication input) {
        return enqueue(country, owner.id(), roomId, command, PUBLISH, null, input,
                () -> listing(country, owner, roomId, input));
    }

    public RequestStatus withdraw(String country, Provider owner, String roomId, UUID command, Withdrawal input) {
        return enqueue(country, owner.id(), roomId, command, WITHDRAW, null, input,
                () -> json.createObjectNode().put("reason", input.reason()));
    }

    public RequestStatus status(String country, String owner, String roomId, UUID command) {
        return db.query("""
                SELECT q.correlation_id, q.listing_version, q.response, q.listing_version < l.listing_version, q.local_error
                FROM pms_listing_request q JOIN pms_listing l USING (room_id)
                WHERE l.country_code=? AND l.provider_id=? AND l.room_id=? AND q.correlation_id=?
                """, (rs, n) -> new RequestStatus(rs.getObject(1, UUID.class), rs.getLong(2), rs.getBoolean(4),
                        rs.getString(3) == null ? null : json.readTree(rs.getString(3)), rs.getString(5)),
                country, owner, roomId, command).stream().findFirst().orElseThrow(PmsListings::missing);
    }

    private RequestStatus enqueue(String country, String owner, String roomId, UUID command, String topic,
            Long expectedVersion, Object input, Supplier<ObjectNode> payload) {
        String request = json.writeValueAsString(input);
        return transaction.execute(status -> {
            if (PUBLISH.equals(topic)) {
                db.update("""
                        INSERT INTO pms_listing(room_id, provider_id, country_code, listing_version)
                        VALUES (?,?,?,0) ON CONFLICT (room_id) DO NOTHING
                        """, roomId, owner, country);
            }
            long previous = db.query("""
                    SELECT listing_version FROM pms_listing
                    WHERE room_id=? AND provider_id=? AND country_code=? FOR UPDATE
                    """, (rs, n) -> rs.getLong(1), roomId, owner, country)
                    .stream().findFirst().orElseThrow(PmsListings::missing);
            if (expectedVersion != null && expectedVersion != previous) return null;
            var replay = db.query("""
                    SELECT room_id=? AND topic=? AND input=CAST(? AS jsonb)
                    FROM pms_listing_request WHERE correlation_id=?
                    """, (rs, n) -> rs.getBoolean(1), roomId, topic, request, command);
            if (!replay.isEmpty()) {
                if (replay.getFirst()) return status(country, owner, roomId, command);
                throw reused();
            }
            long version = previous + 1;
            ObjectNode body = payload.get().put("roomId", roomId).put("listingVersion", version);
            if (db.update("""
                    INSERT INTO pms_listing_request(correlation_id, room_id, listing_version, topic, input, payload)
                    VALUES (?,?,?,?,CAST(? AS jsonb),CAST(? AS jsonb)) ON CONFLICT (correlation_id) DO NOTHING
                    """, command, roomId, version, topic, request, json.writeValueAsString(body)) == 0) throw reused();
            db.update("UPDATE pms_listing SET listing_version=?, next_check_at=now() WHERE room_id=?", version, roomId);
            return new RequestStatus(command, version, false, null, null);
        });
    }

    private ObjectNode listing(String country, Provider owner, String roomId, Publication input) {
        var room = catalogue.room(country, owner.id(), roomId);
        var branch = catalogue.branch(country, owner.id(), room.branchId());
        var city = property.market(country, branch.cityCode()).orElseThrow(PmsListings::missing);
        var expiry = exchange.activeUntil(owner.id());
        ZoneId zone = ZoneId.of(city.timeZone());
        LocalDate validTo = expiry.atZone(zone).toLocalDate().minusDays(1);
        if (!validTo.plusDays(1).atStartOfDay(zone).toInstant().equals(expiry)) {
            throw invalid("Subscription expiry must be midnight in the branch time zone.");
        }
        if (!room.sharedOnPartnerSites()) throw invalid("Enable partner sharing for the room first.");
        if (owner.companyName() == null || owner.companyName().isBlank() || owner.category() == null
                || owner.category().isBlank()) throw invalid("Complete the provider profile first.");
        if (room.description() != null && room.description().codePointCount(0, room.description().length()) > 2000) {
            throw invalid("Room description must be at most 2000 characters.");
        }
        if (!https(mediaOrigin) || room.images().isEmpty() || room.images().size() > 10
                || room.images().stream().anyMatch(image -> !image.url().equals(
                        mediaOrigin + "/api/catalogue-media/" + country + "/" + image.imageId()))) {
            throw invalid("Upload one to ten room images to the public HTTPS catalogue.");
        }
        if (!https(owner.logoUrl())) throw invalid("Provide a permanent HTTPS provider logo.");
        if (input.website() != null && !input.website().isBlank() && !https(input.website())) {
            throw invalid("Provide an HTTPS public website.");
        }
        var listing = json.createObjectNode();
        var provider = listing.putObject("provider").put("providerId", owner.id()).put("name", owner.companyName())
                .put("category", owner.category()).put("logoUrl", owner.logoUrl()).put("description", input.description());
        provider.putObject("publicContact").put("website", Objects.toString(input.website(), ""))
                .put("phone", Objects.toString(input.phone(), ""));
        listing.putObject("branch").put("branchId", branch.branchId()).put("name", branch.name())
                .put("address", branch.address()).putObject("city").put("cityCode", city.cityCode())
                .put("name", city.name()).put("countryCode", city.countryCode()).put("timeZone", city.timeZone());
        listing.put("name", room.name()).put("roomType", room.roomType())
                .put("description", Objects.toString(room.description(), "")).put("maxGuests", room.maxGuests())
                .put("basePricePerNight", prices.convert(room.nightlyPrice(), room.currency()).movePointRight(2).longValueExact())
                .put("totalRooms", room.listedQuantity()).put("subscriptionValidTo", validTo.toString());
        room.amenities().forEach(listing.putArray("amenities")::add);
        var images = listing.putArray("imageUrls");
        room.images().forEach(image -> images.add(image.url()));
        return listing;
    }

    private static boolean https(String value) {
        if (value == null) return false;
        try {
            URI url = URI.create(value);
            return "https".equalsIgnoreCase(url.getScheme()) && url.getHost() != null && url.getUserInfo() == null;
        } catch (IllegalArgumentException exception) {
            return false;
        }
    }

    private record ListingIntent(String country, String owner, String room, long version) {}
    private record Dispatch(UUID correlationId, ListingIntent listing, String topic, int attempt, JsonNode payload) {}

    private boolean shared(ListingIntent listing) {
        try {
            return catalogue.room(listing.country(), listing.owner(), listing.room()).sharedOnPartnerSites();
        } catch (CatalogueException exception) {
            if (exception.kind() == CatalogueException.Kind.MISSING) return false;
            throw exception;
        }
    }

    private void withdrawUnshared(ListingIntent listing) {
        var withdrawal = new Withdrawal("Room no longer shared on partner sites");
        enqueue(listing.country(), listing.owner(), listing.room(), UUID.randomUUID(), WITHDRAW, listing.version(),
                withdrawal, () -> json.createObjectNode().put("reason", withdrawal.reason()));
    }

    @Scheduled(fixedDelay = 1000)
    public void reconcileSharing() {
        var listings = db.query("""
                WITH due AS (
                    SELECT l.room_id FROM pms_listing l JOIN pms_listing_request q
                        ON q.room_id=l.room_id AND q.listing_version=l.listing_version
                    WHERE q.topic=? AND l.next_check_at<=now()
                    ORDER BY l.next_check_at LIMIT 24 FOR UPDATE OF l SKIP LOCKED
                )
                UPDATE pms_listing l SET next_check_at=now()+interval '30 seconds'
                FROM due WHERE l.room_id=due.room_id
                RETURNING l.country_code,l.provider_id,l.room_id,l.listing_version
                """, (rs, n) -> new ListingIntent(rs.getString(1), rs.getString(2), rs.getString(3), rs.getLong(4)), PUBLISH);
        for (var listing : listings) {
            try {
                if (!shared(listing)) withdrawUnshared(listing);
            } catch (org.springframework.dao.DataAccessException exception) {
                log.warn("Unable to check partner sharing for room {}", listing.room(), exception);
            }
        }
    }

    @Scheduled(fixedDelay = 1000)
    public void sendPending() {
        // Claim only the current version so an older intent cannot keep retrying after withdrawal.
        var pending = db.query("""
                WITH due AS (
                    SELECT q.correlation_id, l.provider_id, l.country_code FROM pms_listing_request q JOIN pms_listing l USING (room_id)
                    WHERE q.listing_version=l.listing_version AND q.response IS NULL AND q.local_error IS NULL AND q.next_send_at<=now()
                    ORDER BY q.next_send_at LIMIT 8 FOR UPDATE OF q SKIP LOCKED
                )
                UPDATE pms_listing_request q SET attempt=q.attempt+1, next_send_at=now()+interval '1 minute'
                FROM due WHERE q.correlation_id=due.correlation_id
                RETURNING q.correlation_id,due.country_code,due.provider_id,q.room_id,q.listing_version,q.topic,q.attempt,q.payload
                """, (rs, n) -> new Dispatch(rs.getObject(1, UUID.class),
                        new ListingIntent(rs.getString(2), rs.getString(3), rs.getString(4), rs.getLong(5)),
                        rs.getString(6), rs.getInt(7), json.readTree(rs.getString(8))));
        for (Dispatch item : pending) {
            try {
                if (PUBLISH.equals(item.topic()) && !shared(item.listing())) {
                    withdrawUnshared(item.listing());
                    continue;
                }
                if (PUBLISH.equals(item.topic()) && !stillEntitled(item)) {
                    db.update("""
                            UPDATE pms_listing_request SET local_error='SUBSCRIPTION_INACTIVE'
                            WHERE correlation_id=? AND response IS NULL
                            """, item.correlationId());
                    continue;
                }
                exchange.send(item.topic(), PUBLISH.equals(item.topic()) ? PUBLISHED : WITHDRAWN,
                        item.listing().room(), item.correlationId(), item.attempt(), item.payload());
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
                return;
            } catch (java.util.concurrent.ExecutionException | java.util.concurrent.TimeoutException
                    | org.springframework.kafka.KafkaException exception) {
                log.warn("Unable to deliver PMS listing request {}", item.correlationId(), exception);
            } catch (org.springframework.dao.DataAccessException exception) {
                log.warn("Unable to check catalogue state for PMS listing request {}", item.correlationId(), exception);
            }
        }
    }

    private boolean stillEntitled(Dispatch item) {
        try {
            ZoneId zone = ZoneId.of(item.payload().at("/branch/city/timeZone").asText());
            Instant cutoff = LocalDate.parse(item.payload().path("subscriptionValidTo").asText())
                    .plusDays(1).atStartOfDay(zone).toInstant();
            return cutoff.isAfter(Instant.now()) && !cutoff.isAfter(exchange.activeUntil(item.listing().owner()));
        } catch (ResponseStatusException exception) {
            return false;
        }
    }

    @KafkaListener(topics = {PUBLISHED, WITHDRAWN})
    public void acknowledge(ConsumerRecord<String, String> record) {
        final JsonNode response;
        try {
            response = exchange.response(record.topic(), record.value());
            JsonNode payload = response.path("payload");
            String expectedState = PUBLISHED.equals(record.topic()) ? "PUBLISHED" : "WITHDRAWN";
            if (payload.isObject() && (!payload.path("listingVersion").isIntegralNumber()
                    || !payload.path("listingVersion").canConvertToLong() || !expectedState.equals(payload.path("state").asText())
                    || !payload.path("pmsListingId").isTextual() || payload.path("pmsListingId").asText().isBlank()
                    || (payload.hasNonNull("roomId") && !payload.path("roomId").asText().equals(record.key())))) {
                throw new IllegalArgumentException("Invalid listing acknowledgement.");
            }
        } catch (RuntimeException exception) {
            log.warn("Ignoring invalid PMS listing response on {} at offset {}", record.topic(), record.offset());
            return;
        }
        String payload = json.writeValueAsString(response);
        db.update("""
                UPDATE pms_listing_request SET response=CAST(? AS jsonb), local_error=NULL
                WHERE correlation_id=? AND room_id=? AND topic=? AND response IS NULL
                  AND (CAST(? AS bigint) IS NULL OR listing_version=?)
                """, payload, UUID.fromString(response.path("correlationId").asText()), record.key(),
                PUBLISHED.equals(record.topic()) ? PUBLISH : WITHDRAW,
                response.path("payload").isObject() ? response.path("payload").path("listingVersion").longValue() : null,
                response.path("payload").isObject() ? response.path("payload").path("listingVersion").longValue() : null);
    }

    private static CatalogueException invalid(String message) {
        return new CatalogueException(CatalogueException.Kind.INVALID, message);
    }

    private static CatalogueException reused() {
        return new CatalogueException(CatalogueException.Kind.CONFLICT, "The PMS request ID is already in use.");
    }

    private static CatalogueException missing() {
        return new CatalogueException(CatalogueException.Kind.MISSING, "PMS listing or request not found.");
    }

    @Configuration(proxyBeanMethods = false)
    @EnableScheduling
    @ConditionalOnProperty(name = "property.pms.enabled", havingValue = "true")
    static class Scheduling {}
}
