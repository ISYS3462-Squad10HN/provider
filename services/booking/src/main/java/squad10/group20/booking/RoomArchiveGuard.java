package squad10.group20.booking;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class RoomArchiveGuard {
    public record Scope(String providerId, List<String> roomIds) {}
    private final NamedParameterJdbcTemplate db;
    private final String key;
    public RoomArchiveGuard(NamedParameterJdbcTemplate db, @Value("${BOOKING_INTERNAL_KEY}") String key) {
        this.db = db;
        if (key.isBlank()) throw new IllegalArgumentException("Set BOOKING_INTERNAL_KEY");
        this.key = key;
    }

    @PostMapping("/internal/room-archive")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void close(@RequestHeader(value="X-Internal-Key",defaultValue="") String supplied, @RequestBody Scope scope) {
        setClosed(supplied, scope, true);
    }

    @PostMapping("/internal/room-archive/reopen")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void reopen(@RequestHeader(value="X-Internal-Key",defaultValue="") String supplied, @RequestBody Scope scope) {
        setClosed(supplied, scope, false);
    }

    private void setClosed(String supplied, Scope scope, boolean closed) {
        if (!MessageDigest.isEqual(key.getBytes(StandardCharsets.UTF_8),supplied.getBytes(StandardCharsets.UTF_8)))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        if (scope.providerId() == null || scope.providerId().isBlank() || scope.roomIds() == null
                || scope.roomIds().stream().anyMatch(id -> id == null || id.isBlank()))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        for (String room : scope.roomIds().stream().distinct().sorted().toList()) {
            var args = Map.of("owner",scope.providerId(),"room",room);
            if (!closed) {
                db.update("UPDATE booking_room SET closed=false WHERE provider_id=:owner AND room_id=:room", args);
                continue;
            }
            // The booking insertion trigger takes this same lock. Future bookings cannot enter a closed room.
            db.update("INSERT INTO booking_room(provider_id,room_id,closed) VALUES (:owner,:room,true) ON CONFLICT(provider_id,room_id) DO UPDATE SET closed=true",args);
            if (Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM booking_workflow WHERE provider_id=:owner AND room_id=:room AND status='PENDING')",args,Boolean.class)))
                throw new ResponseStatusException(HttpStatus.CONFLICT,"Room has pending bookings.");
        }
    }
}
