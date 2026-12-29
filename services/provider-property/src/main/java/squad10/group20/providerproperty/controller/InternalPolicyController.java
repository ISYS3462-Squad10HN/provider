package squad10.group20.providerproperty.controller;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import squad10.group20.providerproperty.dto.Catalogue.RoomPolicy;
import squad10.group20.providerproperty.dto.Catalogue.HistoricalPolicy;
import squad10.group20.providerproperty.dto.Catalogue.DiscountEvidence;
import squad10.group20.providerproperty.service.CatalogueService;

@RestController
@RequestMapping("/internal/room-policy")
public class InternalPolicyController {
    private final CatalogueService service;
    private final String secret;

    public InternalPolicyController(CatalogueService service, @Value("${property.internal-token:}") String secret) {
        this.service = service;
        this.secret = secret;
    }

    public record Lookup(String country, String roomId, Instant at) {}

    @PostMapping
    public RoomPolicy lookup(@RequestHeader(value="Authorization", required=false) String authorization,
            @RequestBody Lookup input) {
        authenticate(authorization);
        if (input == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        return service.roomPolicy(input.country(), input.roomId(), input.at());
    }

    @PostMapping("/history")
    public HistoricalPolicy history(@RequestHeader(value="Authorization", required=false) String authorization,
            @RequestBody Lookup input) {
        authenticate(authorization);
        if (input == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        return service.historicalPolicy(input.country(), input.roomId(), input.at());
    }

    @PostMapping("/verify")
    public boolean verify(@RequestHeader(value="Authorization", required=false) String authorization,
            @RequestBody DiscountEvidence evidence) {
        authenticate(authorization);
        return service.verifyDiscount(evidence);
    }

    private void authenticate(String authorization) {
        String expected = "Bearer " + secret;
        if (secret.isBlank() || authorization == null || !MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.UTF_8), authorization.getBytes(StandardCharsets.UTF_8)))
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    }
}
