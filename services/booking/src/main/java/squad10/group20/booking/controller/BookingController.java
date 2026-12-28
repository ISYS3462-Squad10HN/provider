package squad10.group20.booking.controller;

import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import squad10.group20.booking.dto.Booking.*;
import squad10.group20.booking.service.BookingService;

@RestController
@org.springframework.boot.autoconfigure.condition.ConditionalOnProperty(name="booking.drafts-enabled", havingValue="true")
@RequestMapping("/api/booking-drafts")
public class BookingController {
    private final BookingService service;

    public BookingController(BookingService service) {
        this.service = service;
    }

    @PostMapping
    public View create(@RequestHeader("Authorization") String authorization, @Valid @RequestBody DraftInput input) {
        return service.create(authorization, input);
    }

    @GetMapping("/{id}")
    public View get(@RequestHeader("Authorization") String authorization, @PathVariable String id) {
        return service.get(authorization, id);
    }

    @PostMapping("/{id}/confirm")
    public ResponseEntity<View> confirm(@RequestHeader("Authorization") String authorization, @PathVariable String id,
            @Valid @RequestBody Confirm input) {
        var result = service.confirm(authorization, id, input);
        return ResponseEntity.status(result.submitted() ? 200 : 409).body(result.booking());
    }
}
