package squad10.group20.booking;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.namedparam.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@RestController
@RequestMapping("/api/bookings")
public class WorkflowController {
    @JsonIgnoreProperties(ignoreUnknown=true)
    record Provider(String id, String role) {}
    record Page(List<JsonNode> items, String nextCursor) {}
    private static final String VIEW = """
            SELECT booking_id, (SELECT coalesce(jsonb_object_agg(key,value),'{}') FROM jsonb_each(snapshot)
            WHERE key IN ('guestName','guestEmail','premiumMember','branchName','roomName','roomPhotoUrl',
            'roomCount','checkIn','checkOut','adults','children','cancelledBy','decidedAt','paymentStatus',
            'refundFailureReason','nightlyPrice','discount','totalPrice','currency','history')
            AND (key <> 'guestEmail' OR (jsonb_typeof(value) = 'string' AND (value #>> '{}') ~ '[^[:space:]]'))) ||
            jsonb_build_object('id',booking_id,'branchId',branch_id,'status',status,'archived',archived,
            'createdAt',created_at) AS item FROM booking_workflow WHERE provider_id=:owner
            """;
    private final NamedParameterJdbcTemplate db;
    private final RestClient account;
    private final ObjectMapper json;
    private final Reservations reservations;

    public WorkflowController(NamedParameterJdbcTemplate db, ObjectMapper json, Reservations reservations, @Value("${BOOKING_ACCOUNT_URL}") String accountUrl) {
        this.db = db;
        this.json = json;
        this.reservations = reservations;
        var client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
        var factory = new JdkClientHttpRequestFactory(client);
        factory.setReadTimeout(Duration.ofSeconds(5));
        account = RestClient.builder().baseUrl(accountUrl).requestFactory(factory).build();
    }

    private String owner(String token) {
        if (token == null || !token.startsWith("Bearer ")) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        try {
            var provider = account.get().uri("/api/providers/me").header("Authorization",token).retrieve().body(Provider.class);
            if (provider == null || provider.id() == null || !"PROVIDER_RECEPTIONIST".equals(provider.role()))
                throw new ResponseStatusException(HttpStatus.FORBIDDEN);
            return provider.id();
        } catch (RestClientResponseException error) {
            if (error.getStatusCode().value() == 401 || error.getStatusCode().value() == 403)
                throw new ResponseStatusException(error.getStatusCode());
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
        } catch (RestClientException error) { throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE); }
    }

    @GetMapping
    public Page list(@RequestHeader(value="Authorization",required=false) String token,
            @RequestParam(defaultValue="PENDING") String tab, @RequestParam(defaultValue="") String q,
            @RequestParam(required=false) String branchId, @RequestParam(required=false) String cursor) {
        if (!Set.of("PENDING","CONFIRMED","CANCELLED","ARCHIVED").contains(tab))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid booking tab.");
        var args = new MapSqlParameterSource("owner",owner(token)).addValue("q",q).addValue("tab",tab);
        var sql = VIEW + (tab.equals("ARCHIVED") ? " AND archived" : " AND NOT archived AND status=:tab");
        if (branchId != null) { sql += " AND branch_id=:branch"; args.addValue("branch",branchId); }
        sql += " AND (strpos(lower(booking_id),lower(:q))>0 OR strpos(lower(snapshot->>'guestName'),lower(:q))>0)";
        if (cursor != null) {
            args.addValue("cursor",cursor);
            sql += " AND (created_at,booking_id)<(SELECT created_at,booking_id FROM booking_workflow WHERE provider_id=:owner AND booking_id=:cursor)";
        }
        var rows = db.query(sql+" ORDER BY created_at DESC,booking_id DESC LIMIT 21",args,
                (rs,i) -> json.readTree(rs.getString("item")));
        if (rows.size() <= 20) return new Page(rows,null);
        return new Page(rows.subList(0,20),rows.get(19).get("id").asString());
    }

    @GetMapping("/counts")
    public Map<String,Long> counts(@RequestHeader(value="Authorization",required=false) String token,
            @RequestParam(required=false) String branchId) {
        var counts = new HashMap<>(Map.of("PENDING",0L,"CONFIRMED",0L,"CANCELLED",0L,"ARCHIVED",0L));
        var sql = "SELECT CASE WHEN archived THEN 'ARCHIVED' ELSE status END tab, count(*) count FROM booking_workflow WHERE provider_id=:owner";
        var args = new MapSqlParameterSource("owner",owner(token));
        if (branchId != null) { sql += " AND branch_id=:branch"; args.addValue("branch",branchId); }
        db.query(sql+" GROUP BY 1",args,(org.springframework.jdbc.core.RowCallbackHandler) rs -> {
            counts.put(rs.getString(1),rs.getLong(2));
        });
        return counts;
    }

    private JsonNode read(String id, String owner) {
        return db.query(VIEW+" AND booking_id=:id",Map.of("id",id,"owner",owner),
                (rs,i) -> json.readTree(rs.getString("item"))).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Booking not found."));
    }

    @GetMapping("/{id}")
    public JsonNode detail(@RequestHeader(value="Authorization",required=false) String token, @PathVariable String id) {
        return read(id,owner(token));
    }

    record Cancellation(@Size(max=500) String reason) {}

    @PostMapping("/{id}/approval")
    public JsonNode approve(@RequestHeader(value="Authorization",required=false) String token, @PathVariable String id) {
        String owner = owner(token);
        reservations.receptionist(owner,id,true,null);
        return read(id,owner);
    }

    @PostMapping("/{id}/cancellation")
    public JsonNode cancel(@RequestHeader(value="Authorization",required=false) String token, @PathVariable String id,
            @Valid @RequestBody(required=false) Cancellation input) {
        String owner = owner(token);
        String reason = input==null ? null : input.reason();
        reservations.receptionist(owner,id,false,reason);
        return read(id,owner);
    }

    @PostMapping("/{id}/archive")
    @Transactional
    public JsonNode archive(@RequestHeader(value="Authorization",required=false) String token, @PathVariable String id) {
        String owner = owner(token);
        int saved = db.update("UPDATE booking_workflow SET archived=true WHERE provider_id=:owner AND booking_id=:id AND status<>'PENDING'",
                Map.of("id",id,"owner",owner));
        var item = read(id,owner);
        if (saved == 0) throw new ResponseStatusException(HttpStatus.CONFLICT,"Decide the pending booking first.");
        return item;
    }
}
