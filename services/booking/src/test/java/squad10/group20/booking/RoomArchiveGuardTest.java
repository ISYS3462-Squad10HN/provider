package squad10.group20.booking;

import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;

/** Property asks before it archives rooms. */
class RoomArchiveGuardTest extends BookingAppTest {
    @Autowired RoomArchiveGuard guard;

    private RoomArchiveGuard.Scope rooms(String... ids) { return new RoomArchiveGuard.Scope(OWNER,List.of(ids)); }

    private int refusal(Runnable call) {
        return assertThrows(ResponseStatusException.class,call::run).getStatusCode().value();
    }

    @Test void aClosedRoomTakesBookingsAgainOnceItIsReopened() {
        var paid = paidOrder();
        guard.close(KEY,rooms(room()));
        guard.reopen(KEY,rooms(room()));
        assertEquals("PENDING_APPROVAL",reservations.create(paid).get("bookingStatus"));
    }

    @Test void oneRoomWithAPendingBookingKeepsAllOfThemOpen() {
        String waiting = room();
        String id = booked();
        assertEquals(409,refusal(() -> guard.close(KEY,rooms("a-free-room",waiting))));
        assertEquals(0,db.queryForObject("SELECT count(*) FROM booking_room WHERE room_id='a-free-room' AND closed",Integer.class));
        post("/"+id+"/approval");
        guard.close(KEY,rooms("a-free-room",waiting));
        assertEquals(2,db.queryForObject("SELECT count(*) FROM booking_room WHERE room_id IN ('a-free-room',?) AND closed",Integer.class,waiting));
    }

    @Test void onlyPropertyMayCloseOrReopenARoom() {
        for (String key : List.of("","wrong")) {
            assertEquals(403,refusal(() -> guard.close(key,rooms(room()))));
            assertEquals(403,refusal(() -> guard.reopen(key,rooms(room()))));
        }
        assertEquals(0,db.queryForObject("SELECT count(*) FROM booking_room WHERE room_id=?",Integer.class,room()));
        assertThrows(IllegalArgumentException.class,() -> new RoomArchiveGuard(null," "));
    }

    @Test void aRequestWithoutAProviderOrRoomIsRefused() {
        assertEquals(400,refusal(() -> guard.close(KEY,new RoomArchiveGuard.Scope(null,List.of("a")))));
        assertEquals(400,refusal(() -> guard.close(KEY,new RoomArchiveGuard.Scope(" ",List.of("a")))));
        assertEquals(400,refusal(() -> guard.close(KEY,new RoomArchiveGuard.Scope(OWNER,null))));
        var withNothing = new ArrayList<String>();
        withNothing.add(null);
        assertEquals(400,refusal(() -> guard.close(KEY,new RoomArchiveGuard.Scope(OWNER,withNothing))));
        assertEquals(400,refusal(() -> guard.close(KEY,rooms(" "))));
    }
}
