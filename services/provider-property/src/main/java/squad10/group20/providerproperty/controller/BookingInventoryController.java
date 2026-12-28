package squad10.group20.providerproperty.controller;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import squad10.group20.providerproperty.dto.PropertyMessages.Listing;
import squad10.group20.providerproperty.repository.JdbcCatalogueRepository;
import squad10.group20.providerproperty.repository.PropertyRepository;
import squad10.group20.providerproperty.service.CatalogueService;
import squad10.group20.providerproperty.service.UsdPrices;

@RestController
@RequestMapping("/internal/booking-inventory")
public class BookingInventoryController {
    public record Stay(String providerId, String roomId, LocalDate checkIn, LocalDate checkOut, int quantity) {}
    public record Offer(String country, String branchId, String branchName, String roomName, String providerName,
            String photo, int maxGuests, int available, BigDecimal nightlyPrice, String discountId,
            String discountName, BigDecimal discountPercentage, Long discountRevision) {}
    public record Hold(String allocationId, String country, Stay stay) {}
    public record Release(String allocationId, String country) {}

    private final JdbcCatalogueRepository catalogue;
    private final CatalogueService service;
    private final PropertyRepository property;
    private final UsdPrices prices;
    private final byte[] key;

    public BookingInventoryController(JdbcCatalogueRepository catalogue, CatalogueService service,
            PropertyRepository property, UsdPrices prices, @Value("${BOOKING_INTERNAL_KEY:}") String key) {
        this.catalogue = catalogue;
        this.service = service;
        this.property = property;
        this.prices = prices;
        this.key = key.getBytes(StandardCharsets.UTF_8);
    }

    private void authenticate(String supplied) {
        if (key.length == 0 || !MessageDigest.isEqual(key, supplied.getBytes(StandardCharsets.UTF_8)))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    }

    private void validate(Stay stay) {
        if (stay == null || stay.providerId() == null || stay.roomId() == null || stay.checkIn() == null
                || stay.checkOut() == null || !stay.checkOut().isAfter(stay.checkIn())
                || ChronoUnit.DAYS.between(stay.checkIn(), stay.checkOut()) > 30 || stay.quantity() < 1)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid stay.");
    }

    @PostMapping("/quote")
    public Offer quote(@RequestHeader(value="X-Internal-Key", defaultValue="") String key, @RequestBody Stay stay) {
        authenticate(key);
        validate(stay);
        Offer offer = null;
        for (String country : property.countriesForProvider(stay.providerId())) {
            var found = listings(country, stay);
            if (found.isEmpty()) continue;
            if (offer != null || found.size() != 1)
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Room identifier is ambiguous.");
            Listing room = found.getFirst();
            var branch = service.branch(country, stay.providerId(), room.branchId());
            var policy = room.policy();
            offer = new Offer(country, room.branchId(), branch.name(), room.roomName(), room.providerName(),
                    room.photos().isEmpty() ? null : room.photos().getFirst().url(), room.maxGuests(),
                    room.availableQuantity(), prices.convert(room.price(), room.currency()),
                    policy == null ? null : policy.policyId(), policy == null ? null : policy.packageName(),
                    policy == null ? null : policy.discountPercentage(), policy == null ? null : policy.revision());
        }
        if (offer == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Room is not listed.");
        return offer;
    }

    private List<Listing> listings(String country, Stay stay) {
        return property.listings(country, null, stay.providerId(), stay.roomId(), stay.checkIn(), stay.checkOut());
    }

    @PostMapping("/hold")
    public boolean hold(@RequestHeader(value="X-Internal-Key", defaultValue="") String key, @RequestBody Hold hold) {
        authenticate(key);
        validate(hold.stay());
        var stay = hold.stay();
        return catalogue.withOwnerLock(hold.country(), stay.providerId(), () ->
                catalogue.holdInventory(hold.country(), hold.allocationId(), stay.providerId(), stay.roomId(),
                        stay.checkIn(), stay.checkOut(), stay.quantity(),
                        () -> listings(hold.country(), stay).stream().anyMatch(l -> l.availableQuantity() >= stay.quantity())));
    }

    @PostMapping("/release")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void release(@RequestHeader(value="X-Internal-Key", defaultValue="") String key, @RequestBody Release release) {
        authenticate(key);
        catalogue.releaseInventory(release.country(), release.allocationId());
    }
}
