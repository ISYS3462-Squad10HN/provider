package squad10.group20.booking;

import java.util.HashSet;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import tools.jackson.databind.JsonNode;
import static org.junit.jupiter.api.Assertions.*;

/** The booking list of the web app, over HTTP. */
class WorkflowControllerTest extends BookingAppTest {
    private final String owner = "owner-"+UUID.randomUUID();

    private void bookings(int count, String branch, String status, boolean archived) {
        db.update("""
                INSERT INTO booking_workflow(booking_id,provider_id,branch_id,room_id,status,archived,created_at,snapshot)
                SELECT ?||'-'||lpad(n::text,3,'0'),?,?,'room',?,?,now()-n*interval '1 minute',
                jsonb_build_object('guestName','Guest '||n,'internalNote','not for the web app') FROM generate_series(1,?) n
                """,branch+"-"+owner,owner,branch,status,archived,count);
    }

    private JsonNode list(String query) {
        var answer = send(owner,"GET",query,null);
        assertEquals(200,answer.status());
        return answer.body();
    }

    @Test void allPagesTogetherShowEveryBookingOnce() {
        bookings(45,"a","PENDING",false);
        var seen = new HashSet<String>();
        String cursor = "";
        int pages = 0;
        do {
            var page = list(cursor);
            page.path("items").forEach(item -> assertTrue(seen.add(item.path("id").asString())));
            assertTrue(page.path("items").size()<=20);
            pages++;
            cursor = page.path("nextCursor").isString() ? "?cursor="+page.path("nextCursor").asString() : null;
        } while (cursor!=null);
        assertEquals(45,seen.size());
        assertEquals(3,pages);
    }

    @Test void aFullLastPageHasNoNextOne() {
        bookings(20,"a","PENDING",false);
        var page = list("");
        assertEquals(20,page.path("items").size());
        assertFalse(page.path("nextCursor").isString());
        assertEquals("Guest 1",page.at("/items/0/guestName").asString());
        assertTrue(page.at("/items/0/internalNote").isMissingNode(),"only the agreed fields leave the service");
    }

    @Test void tabsBranchesAndSearchNarrowTheList() {
        bookings(2,"a","PENDING",false);
        bookings(3,"b","CONFIRMED",false);
        bookings(4,"c","CANCELLED",false);
        bookings(5,"d","CONFIRMED",true);
        assertEquals(2,list("").path("items").size());
        assertEquals(3,list("?tab=CONFIRMED").path("items").size());
        assertEquals(4,list("?tab=CANCELLED").path("items").size());
        assertEquals(5,list("?tab=ARCHIVED").path("items").size());
        assertEquals(0,list("?tab=CONFIRMED&branchId=a").path("items").size());
        assertEquals(1,list("?tab=CONFIRMED&q=gUEST%202").path("items").size());
        assertEquals(1,list("?tab=CONFIRMED&q=B-"+owner+"-003").path("items").size());
        assertEquals(0,list("?tab=CONFIRMED&q=%25").path("items").size(),"% is a letter here, not a wildcard");

        var counts = list("/counts");
        assertEquals(List.of(2,3,4,5),List.of("PENDING","CONFIRMED","CANCELLED","ARCHIVED").stream().map(tab -> counts.path(tab).asInt()).toList());
        var ofBranch = list("/counts?branchId=b");
        assertEquals(3,ofBranch.path("CONFIRMED").asInt());
        assertEquals(0,ofBranch.path("PENDING").asInt());
        assertEquals(400,send(owner,"GET","?tab=DELETED",null).status());
    }

    @ParameterizedTest
    @CsvSource({",401","status-401,401","status-403,403","customer,403","status-500,503","status-404,503"})
    void whoeverCannotBeCheckedDoesNotGetIn(String token, int expected) {
        String id = booked();
        assertEquals(expected,send(token,"GET","",null).status());
        assertEquals(expected,send(token,"GET","/counts",null).status());
        assertEquals(expected,send(token,"GET","/"+id,null).status());
        for (String action : List.of("approval","cancellation","archive"))
            assertEquals(expected,send(token,"POST","/"+id+"/"+action,null).status(),action);
        assertEquals("PENDING",get("/"+id).body().path("status").asString());
        assertEquals(List.of(),moneyDecisions());
    }
}
