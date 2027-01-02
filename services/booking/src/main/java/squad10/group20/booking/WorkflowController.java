package squad10.group20.booking;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import java.net.http.HttpClient;
import java.time.Duration;
import java.time.LocalDate;
import java.util.*;
import org.springframework.format.annotation.DateTimeFormat;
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
    // Existing workflows can read the country from the immutable reservation quote.
    private static final String COUNTRY = "coalesce(snapshot->>'countryCode',(SELECT quote #>> '{offer,country}'"
            + " FROM reservation_order WHERE reservation_order.booking_id=booking_workflow.booking_id))";
    private static final String CHECK_IN = "coalesce(snapshot->>'checkIn','')";
    // Legacy snapshots did not store the approved refund amount. Read only the current, matched refund action.
    private static final String LEGACY_REFUND = """
            CASE WHEN status='CANCELLED' AND snapshot->>'paymentStatus' IN ('REFUND_PENDING','REFUNDED','FAILED')
                AND snapshot->>'refundAmount' IS NULL
            THEN coalesce((SELECT jsonb_build_object('refundAmount', pa.amount_minor / 100.0)
                FROM reservation_order ro JOIN booking_payment_action pa
                    ON pa.action_id=ro.decision->>'paymentActionId' AND pa.origin=ro.origin AND pa.order_id=ro.order_id
                WHERE ro.booking_id=booking_workflow.booking_id AND pa.booking_id=ro.booking_id
                    AND pa.action='REFUND'), '{}')
            ELSE '{}' END
            """;
    private static final String VIEW = """
            SELECT booking_id, (SELECT coalesce(jsonb_object_agg(key,value),'{}') FROM jsonb_each(snapshot)
            WHERE key IN ('guestName','guestEmail','premiumMember','branchName','roomName','roomPhotoUrl',
            'roomCount','checkIn','checkOut','adults','children','cancelledBy','decidedAt','paymentStatus',
            'refundFailureReason','refundAmount','refundUpdatedAt','nightlyPrice','discount','totalPrice','currency','history')
            AND (key <> 'guestEmail' OR (jsonb_typeof(value) = 'string' AND (value #>> '{}') ~ '[^[:space:]]'))) ||
            jsonb_build_object('id',booking_id,'branchId',branch_id,'status',status,'archived',archived,
            'createdAt',created_at,'countryCode',%s) || %s AS item FROM booking_workflow WHERE provider_id=:owner
            """.formatted(COUNTRY, LEGACY_REFUND);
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
            @RequestParam(required=false) String branchId, @RequestParam(required=false) String cursor,
            @RequestParam(required=false) String country, @RequestParam(required=false) @DateTimeFormat(iso=DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required=false) @DateTimeFormat(iso=DateTimeFormat.ISO.DATE) LocalDate to, @RequestParam(defaultValue="requested-desc") String sort) {
        if (!Set.of("PENDING","CONFIRMED","CANCELLED","ARCHIVED").contains(tab))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid booking tab.");
        if (from != null && to != null && from.isAfter(to))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid booking date range.");
        var ordering = switch (sort) {
            case "check-in-asc" -> new Ordering(CHECK_IN, true);
            case "check-in-desc" -> new Ordering(CHECK_IN, false);
            case "requested-asc" -> new Ordering("created_at", true);
            case "requested-desc" -> new Ordering("created_at", false);
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported booking sort.");
        };
        var args = new MapSqlParameterSource("owner",owner(token)).addValue("q",q).addValue("tab",tab);
        var sql = VIEW + (tab.equals("ARCHIVED") ? " AND archived" : " AND NOT archived AND status=:tab");
        sql += location(args, branchId, country);
        sql += " AND (strpos(lower(booking_id),lower(:q))>0 OR strpos(lower(snapshot->>'guestName'),lower(:q))>0)";
        if (from != null) {
            args.addValue("from", from.toString());
            sql += " AND " + CHECK_IN + ">=:from";
        }
        if (to != null) {
            args.addValue("to", to.toString());
            sql += " AND " + CHECK_IN + "<>'' AND " + CHECK_IN + "<=:to";
        }
        String key = ordering.column();
        if (cursor != null) {
            args.addValue("cursor",cursor);
            sql += " AND (" + key + ",booking_id)" + (ordering.ascending() ? ">" : "<")
                    + "(SELECT " + key + ",booking_id FROM booking_workflow WHERE provider_id=:owner AND booking_id=:cursor)";
        }
        String direction = ordering.ascending() ? " ASC" : " DESC";
        var rows = db.query(sql + " ORDER BY " + key + direction + ",booking_id" + direction + " LIMIT 21", args,
                (rs,i) -> json.readTree(rs.getString("item")));
        if (rows.size() <= 20) return new Page(rows,null);
        return new Page(rows.subList(0,20),rows.get(19).get("id").asString());
    }

    private record Ordering(String column, boolean ascending) {}

    private static String location(MapSqlParameterSource args, String branchId, String country) {
        String predicate = "";
        if (branchId != null) {
            args.addValue("branch", branchId);
            predicate = " AND branch_id=:branch";
        }
        if (country != null) {
            if (!Set.of("JP", "KR").contains(country)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            args.addValue("country", country);
            predicate += " AND " + COUNTRY + "=:country";
        }
        return predicate;
    }

    @GetMapping("/counts")
    public Map<String,Long> counts(@RequestHeader(value="Authorization",required=false) String token,
            @RequestParam(required=false) String branchId, @RequestParam(required=false) String country) {
        var counts = new HashMap<>(Map.of("PENDING",0L,"CONFIRMED",0L,"CANCELLED",0L,"ARCHIVED",0L));
        var sql = "SELECT CASE WHEN archived THEN 'ARCHIVED' ELSE status END tab, count(*) count FROM booking_workflow WHERE provider_id=:owner";
        var args = new MapSqlParameterSource("owner",owner(token));
        sql += location(args, branchId, country);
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
