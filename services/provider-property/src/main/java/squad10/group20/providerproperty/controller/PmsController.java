package squad10.group20.providerproperty.controller;

import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import squad10.group20.providerproperty.config.ProviderAccess.Provider;
import squad10.group20.providerproperty.service.PmsListings;
import squad10.group20.providerproperty.service.PmsRatings;

@RestController
@RequestMapping("/api/catalogue/pms")
@ConditionalOnProperty(name = "property.pms.enabled", havingValue = "true")
public class PmsController {
    private final PmsListings listings;
    private final PmsRatings ratings;

    public PmsController(PmsListings listings, PmsRatings ratings) {
        this.listings = listings;
        this.ratings = ratings;
    }

    @PostMapping("/{country}/rooms/{roomId}/requests/{requestId}/publish")
    public ResponseEntity<PmsListings.RequestStatus> publish(@PathVariable String country, @PathVariable String roomId,
            @PathVariable UUID requestId, @RequestAttribute("catalogueProvider") Provider owner,
            @Valid @RequestBody PmsListings.Publication body) {
        return accepted(listings.publish(country, owner, roomId, requestId, body));
    }

    @PostMapping("/{country}/rooms/{roomId}/requests/{requestId}/withdraw")
    public ResponseEntity<PmsListings.RequestStatus> withdraw(@PathVariable String country, @PathVariable String roomId,
            @PathVariable UUID requestId, @RequestAttribute("catalogueProvider") Provider owner,
            @Valid @RequestBody PmsListings.Withdrawal body) {
        return accepted(listings.withdraw(country, owner, roomId, requestId, body));
    }

    @GetMapping("/{country}/rooms/{roomId}/requests/{requestId}")
    public ResponseEntity<PmsListings.RequestStatus> status(@PathVariable String country, @PathVariable String roomId,
            @PathVariable UUID requestId, @RequestAttribute("catalogueProvider") Provider owner) {
        return accepted(listings.status(country, owner.id(), roomId, requestId));
    }

    @GetMapping("/ratings")
    public ResponseEntity<PmsRatings.Ratings> ratings(@RequestAttribute("catalogueProvider") Provider owner) {
        return ResponseEntity.ok().cacheControl(org.springframework.http.CacheControl.noStore())
                .body(ratings.lookup(List.of(owner.id())));
    }

    private ResponseEntity<PmsListings.RequestStatus> accepted(PmsListings.RequestStatus status) {
        boolean pending = status.response() == null && status.localError() == null && !status.superseded();
        return ResponseEntity.status(pending ? HttpStatus.ACCEPTED : HttpStatus.OK)
                .body(status);
    }
}
