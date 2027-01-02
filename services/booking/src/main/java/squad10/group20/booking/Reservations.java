package squad10.group20.booking;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.*;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Service
public class Reservations {
    public record Order(String originSquadId, String orderId) {}
    public record Stay(String providerId, String roomId, LocalDate checkIn, LocalDate checkOut, int quantity) {}
    public record Offer(String country, String branchId, String branchName, String roomName, String providerName,
            String photo, int maxGuests, int available, BigDecimal nightlyPrice, String discountId,
            String discountName, BigDecimal discountPercentage, Long discountRevision) {}
    public record Terms(Stay stay, int adults, int children, String membershipTier, Instant membershipValidUntil) {}
    public record Quote(String quoteId, Terms terms, Offer offer, long amountMinor, long discountAmountMinor,
                        String discountId, Instant expiresAt, Instant issuedAt) {}
    public record Payment(String paymentId, String status, long amountMinor, String currency, String providerReference,
                          Instant capturedAt) {}
    public record Decision(String action, String paymentActionId, long amountMinor, String currency) {}
    record Current(Quote quote, Payment payment, String bookingId, String customerId, String state,
                   int revision, Decision decision, String rejectionCode) {}
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Failure(String errorCode, String message) {}

    private final JdbcTemplate db;
    private final ObjectMapper json;
    private final RestClient property;
    private final String internalKey;

    public Reservations(JdbcTemplate db, ObjectMapper json,
            @Value("${BOOKING_PROPERTY_URL:http://localhost:8082}") String propertyUrl,
            @Value("${BOOKING_INTERNAL_KEY}") String internalKey) {
        this.db = db;
        this.json = json;
        this.internalKey = internalKey;
        var client = java.net.http.HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
        var factory = new JdkClientHttpRequestFactory(client);
        factory.setReadTimeout(Duration.ofSeconds(4));
        property = RestClient.builder().baseUrl(propertyUrl).requestFactory(factory).build();
    }

    private static ResponseStatusException invalid(String reason) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, reason);
    }

    public static String required(JsonNode body, String name) {
        var value = body.path(name);
        if (!value.isString() || value.asString().isBlank() || value.asString().length() > (name.equals("providerReference") ? 256 : 64))
            throw invalid("Invalid " + name);
        return value.asString();
    }

    static String optional(JsonNode body, String name) {
        return body.path(name).isString() ? body.path(name).asString() : null;
    }

    private static int integer(JsonNode body, String field) {
        var node = body.path(field);
        if (!node.isIntegralNumber() || !node.canConvertToInt()) throw invalid("Invalid " + field);
        return node.asInt();
    }

    static Order order(JsonNode body) {
        return new Order(required(body,"originSquadId"),required(body,"orderId"));
    }

    private static LocalDate date(JsonNode body, String field) {
        try {
            return LocalDate.parse(required(body, field));
        } catch (DateTimeParseException error) {
            throw invalid("Invalid " + field);
        }
    }

    private Terms terms(JsonNode b) {
        var in = date(b,"checkInDate");
        var out = date(b,"checkOutDate");
        long nights = ChronoUnit.DAYS.between(in,out);
        int adults = integer(b,"adults");
        int children = integer(b,"children");
        int count = integer(b,"roomQuantity");
        String tier = required(b,"membershipTier");
        if (nights < 1 || nights > 30 || adults < 1 || children < 0 || count < 1 || count > (long) adults + children
                || !Set.of("PREMIUM","STANDARD").contains(tier)) throw invalid("Invalid stay or membership.");
        Instant validUntil = tier.equals("PREMIUM") ? Instant.parse(required(b,"membershipValidUntil")) : null;
        return new Terms(new Stay(required(b,"providerId"),required(b,"roomId"),in,out,count),adults,children,tier,validUntil);
    }

    private String encode(Object value) { return json.writeValueAsString(value); }
    private <T> T decode(String value, Class<T> type) { return value == null ? null : json.readValue(value,type); }

    private Current lock(Order order) {
        db.update("INSERT INTO reservation_order(origin,order_id) VALUES (?,?) ON CONFLICT DO NOTHING",
                order.originSquadId(),order.orderId());
        return find(order,true);
    }

    private Current find(Order order, boolean locked) {
        return db.query("SELECT * FROM reservation_order WHERE origin=? AND order_id=?"+(locked ? " FOR UPDATE" : ""), (rs,i) -> new Current(decode(rs.getString("quote"),Quote.class),decode(rs.getString("payment"),Payment.class),
                rs.getString("booking_id"),rs.getString("customer_id"),rs.getString("state"),rs.getInt("revision"),
                decode(rs.getString("decision"),Decision.class),rs.getString("rejection_code")),
                order.originSquadId(),order.orderId()).stream().findFirst().orElse(null);
    }

    private <T> T property(String path, Object data, Class<T> response) {
        return property.post().uri("/internal/booking-inventory/" + path).header("X-Internal-Key",internalKey)
                .body(data).retrieve().body(response);
    }

    private Map<String,Object> reply(Order order, String status) {
        var result = new LinkedHashMap<String,Object>();
        result.put("orderId",order.orderId());
        result.put("status",status);
        return result;
    }

    @Transactional
    public Map<String,Object> quote(JsonNode body) {
        var order = order(body);
        var terms = terms(body);
        var current = lock(order);
        Quote quote = current.quote();
        if (quote != null && !quote.terms().equals(terms)) throw invalid("Order is already bound to another stay.");
        if (quote == null) {
            Offer offer;
            try {
                offer = property("quote",terms.stay(),Offer.class);
            } catch (HttpClientErrorException.NotFound missing) {
                var result = reply(order,"REJECTED");
                result.put("error",new Failure("ERR_ROOM_NOT_FOUND","Room is not listed."));
                return result;
            }
            var stay = terms.stay();
            if (offer == null) throw new IllegalStateException("Empty inventory response");
            var zone = ZoneId.of("JP".equals(offer.country()) ? "Asia/Tokyo" : "Asia/Seoul");
            if (stay.checkIn().isBefore(LocalDate.now(zone)) || offer.available() < stay.quantity()
                    || (long) terms.adults() + terms.children() > (long) stay.quantity() * offer.maxGuests()) {
                var result = reply(order,"REJECTED");
                result.put("error",new Failure("ERR_ROOM_UNAVAILABLE","The room cannot accommodate this stay."));
                return result;
            }
            long subtotal = minor(offer.nightlyPrice().multiply(BigDecimal.valueOf(stay.quantity()))
                    .multiply(BigDecimal.valueOf(ChronoUnit.DAYS.between(stay.checkIn(),stay.checkOut()))));
            Instant issued = Instant.now();
            String discountId = null;
            long discount = 0;
            if (offer.discountId() != null && terms.membershipValidUntil() != null
                    && terms.membershipValidUntil().isAfter(issued)) {
                discountId = offer.discountId();
                discount = squad10.group20.booking.service.Discounts.amount(subtotal,offer.discountPercentage());
            }
            Instant expires = issued.plusSeconds(600);
            if (discountId != null && terms.membershipValidUntil().isBefore(expires)) expires = terms.membershipValidUntil();
            quote = new Quote(UUID.randomUUID().toString(),terms,offer,subtotal-discount,discount,discountId,expires,issued);
            db.update("UPDATE reservation_order SET quote=?::jsonb WHERE origin=? AND order_id=?",
                    encode(quote),order.originSquadId(),order.orderId());
        }
        var response = reply(order,"QUOTED");
        response.put("quoteId",quote.quoteId());
        response.put("amountMinor",quote.amountMinor());
        response.put("currency","USD");
        response.put("appliedDiscountId",quote.discountId());
        response.put("discountAmountMinor",quote.discountAmountMinor());
        response.put("expiresAt",quote.expiresAt().toString());
        return response;
    }

    static long minor(BigDecimal usd) {
        return usd.movePointRight(2).setScale(0,RoundingMode.HALF_UP).longValueExact();
    }

    private Payment payment(JsonNode value, Quote quote) {
        var amount = value.path("amountMinor");
        if (!amount.isIntegralNumber() || !amount.canConvertToLong()) throw invalid("Invalid payment amount.");
        var payment = new Payment(required(value,"paymentId"),required(value,"status"),amount.asLong(),
                required(value,"currency"),required(value,"providerReference"),Instant.parse(required(value,"capturedAt")));
        if (!payment.status().equals("CAPTURED") || !payment.currency().matches("[A-Z]{3}") || payment.amountMinor() < 0
                || payment.capturedAt().isBefore(quote.issuedAt()) || payment.capturedAt().isAfter(Instant.now()))
            throw invalid("Invalid capture evidence.");
        return payment;
    }

    private void bindPayment(Order order, Payment payment, String customer) {
        db.update("""
                UPDATE reservation_order SET payment=?::jsonb,payment_id=?,payment_reference=?,customer_id=? WHERE origin=? AND order_id=?
                """,encode(payment),payment.paymentId(),payment.providerReference(),customer,order.originSquadId(),order.orderId());
    }

    private String allocation(Order order) {
        return encode(List.of(order.originSquadId(),order.orderId()));
    }

    @Transactional
    public Map<String,Object> create(JsonNode body) {
        var order = order(body);
        var current = lock(order);
        var quote = current.quote();
        String customer = required(body,"customerId");
        if (quote == null) throw invalid("Booking has no matching quote.");
        var payment = payment(body.path("payment"),quote);
        if (current.payment() != null) {
            if (!current.payment().equals(payment) || !customer.equals(current.customerId())) throw invalid("Order capture changed.");
            if (current.bookingId() != null && !matchesQuote(body, quote))
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Accepted booking terms changed.");
            return createReply(order,current);
        }

        var stay = quote.terms().stay();
        db.update("INSERT INTO booking_room(provider_id,room_id) VALUES (?,?) ON CONFLICT DO NOTHING",
                stay.providerId(),stay.roomId());
        Boolean closed = db.queryForObject("SELECT closed FROM booking_room WHERE provider_id=? AND room_id=? FOR UPDATE",
                Boolean.class,stay.providerId(),stay.roomId());
        bindPayment(order,payment,customer);
        String refusal = null;
        if (!matchesQuote(body, quote)
                || payment.amountMinor()!=quote.amountMinor() || !"USD".equals(payment.currency()))
            refusal = "ERR_PRICE_MISMATCH";
        else if (!payment.capturedAt().isBefore(quote.expiresAt())) refusal = "ERR_QUOTE_EXPIRED";
        else if (Boolean.TRUE.equals(closed)) refusal = "ERR_ROOM_UNAVAILABLE";
        if (refusal==null) {
            try {
                if (!Boolean.TRUE.equals(property("hold",
                        Map.of("allocationId",allocation(order),"country",quote.offer().country(),"stay",stay),Boolean.class)))
                    refusal = "ERR_ROOM_UNAVAILABLE";
            } catch (HttpClientErrorException.NotFound missing) {
                refusal = "ERR_ROOM_UNAVAILABLE";
            }
        }
        if (refusal!=null) {
            reject(order,quote,customer,payment,refusal,null);
            return createReply(order,lock(order));
        }

        String id = UUID.randomUUID().toString();
        var snapshot = snapshot(body,quote);
        db.update("""
                INSERT INTO booking_workflow(booking_id,provider_id,room_id,branch_id,status,created_at,snapshot)
                VALUES (?,?,?,?,'PENDING',now(),?::jsonb)
                """,id,stay.providerId(),stay.roomId(),quote.offer().branchId(),encode(snapshot));
        db.update("""
                UPDATE reservation_order SET booking_id=?,state='PENDING_APPROVAL',revision=1
                WHERE origin=? AND order_id=?
                """,id,order.originSquadId(),order.orderId());
        return createReply(order,lock(order));
    }

    private boolean matchesQuote(JsonNode body, Quote quote) {
        return quote.quoteId().equals(required(body,"quoteId")) && quote.terms().equals(terms(body));
    }

    private Map<String,Object> snapshot(JsonNode request, Quote quote) {
        var terms = quote.terms();
        var stay = terms.stay();
        var offer = quote.offer();
        var snapshot = new LinkedHashMap<String,Object>();
        snapshot.put("guestName",Objects.requireNonNullElse(optional(request,"customerFullName"),"Guest"));
        snapshot.put("guestEmail","");
        snapshot.put("premiumMember","PREMIUM".equals(terms.membershipTier()));
        snapshot.put("branchName",offer.branchName());
        snapshot.put("countryCode",offer.country());
        snapshot.put("roomName",offer.roomName());
        snapshot.put("roomPhotoUrl",offer.photo());
        snapshot.put("roomCount",stay.quantity());
        snapshot.put("checkIn",stay.checkIn());
        snapshot.put("checkOut",stay.checkOut());
        snapshot.put("adults",terms.adults());
        snapshot.put("children",terms.children());
        snapshot.put("paymentStatus","HELD");
        snapshot.put("nightlyPrice",offer.nightlyPrice());
        snapshot.put("totalPrice",BigDecimal.valueOf(quote.amountMinor(),2));
        snapshot.put("currency","USD");
        snapshot.put("history",List.of(Map.of("at",Instant.now(),"text","Booking received")));
        if (quote.discountId()!=null)
            snapshot.put("discount",Map.of("name",offer.discountName(),"amount",BigDecimal.valueOf(quote.discountAmountMinor(),2)));
        return snapshot;
    }

    private Decision decision(String action, Quote quote) {
        return new Decision(action,UUID.randomUUID().toString(),quote.amountMinor(),"USD");
    }

    private Map<String,Object> createReply(Order order, Current current) {
        var result = new LinkedHashMap<String,Object>();
        result.put("orderId",order.orderId());
        result.put("bookingId",current.bookingId());
        result.put("revision",1);
        if (current.bookingId()!=null) {
            result.put("bookingStatus","PENDING_APPROVAL");
            result.put("reviewEligibleFrom",current.quote().terms().stay().checkIn().toString());
        } else {
            result.put("bookingStatus","REJECTED");
            result.put("paymentDecision",current.decision());
            result.put("error",new Failure(current.rejectionCode(),"Reservation could not be accepted."));
        }
        return result;
    }

    @Transactional(readOnly=true)
    public Map<String,Object> status(JsonNode body) {
        var order = order(body);
        var current = find(order,false);
        var result = new LinkedHashMap<String,Object>();
        result.put("orderId",order.orderId());
        if (current==null || current.state()==null) {
            result.put("result","UNKNOWN");
            return result;
        }
        result.put("revision",current.revision());
        if (current.bookingId()!=null) {
            result.put("result","FOUND");
            result.put("reservation",Map.of("bookingId",current.bookingId(),"bookingStatus",current.state()));
        } else {
            result.put("result","TERMINAL_REJECTION");
            result.put("rejectionCode",current.rejectionCode());
        }
        if (current.decision()!=null) result.put("paymentDecision",current.decision());
        return result;
    }

    @Transactional
    public void receptionist(String owner, String id, boolean approve, String reason) {
        var order = db.query("""
                SELECT r.origin,r.order_id FROM reservation_order r JOIN booking_workflow w ON w.booking_id=r.booking_id
                WHERE w.provider_id=? AND r.booking_id=?
                """, (rs,i)->new Order(rs.getString(1),rs.getString(2)),owner,id).stream().findFirst()
                .orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"Reservation not found."));
        transition(order,lock(order),approve,"PROVIDER",reason);
    }

    private void transition(Order order, Current current, boolean approve, String actor, String reason) {
        String id = current.bookingId();
        String state = current.state();
        if ((approve && "CONFIRMED".equals(state)) || (!approve && state.startsWith("CANCELLED"))) return;
        if (approve && !"PENDING_APPROVAL".equals(state))
            throw new ResponseStatusException(HttpStatus.CONFLICT,"Booking is no longer pending.");
        String next = approve ? "CONFIRMED" : "CANCELLED_BY_"+actor;
        Instant now = Instant.now();
        var change = new LinkedHashMap<String,Object>();
        change.put("decidedAt",now);
        change.put("cancelledBy",approve ? null : actor);
        if (!approve) change.put("paymentStatus","REFUND_PENDING");
        var event = List.of(Map.of("at",now,"text",approve ? "Booking approved" : "Booking cancelled by "+actor.toLowerCase(Locale.ROOT)));
        int rows = db.update("""
                UPDATE booking_workflow SET status=?,snapshot=(snapshot || ?::jsonb) ||
                    jsonb_build_object('history',coalesce(snapshot->'history','[]'::jsonb) || ?::jsonb)
                WHERE booking_id=? AND (NOT archived OR ?)
                """,approve ? "CONFIRMED" : "CANCELLED",encode(change),encode(event),id,"CUSTOMER".equals(actor));
        if (rows!=1) throw new ResponseStatusException(HttpStatus.CONFLICT,"Booking is archived.");
        var decision = decision(approve ? "RELEASE" : "REFUND",current.quote());
        outcome(order,current.quote(),current.customerId(),id,current.revision()+1,next,
                approve ? "RECEPTIONIST" : actor.equals("PROVIDER") ? "RECEPTIONIST" : "CUSTOMER",decision,reason);
        if (!approve) enqueue(order,"INVENTORY_RELEASE",current.revision()+1,
                Map.of("country",current.quote().offer().country(),"allocationId",allocation(order)));
    }

    @Transactional
    public Map<String,Object> cancel(JsonNode body) {
        var order = order(body);
        String customer = required(body,"customerId");
        String reason = optional(body,"reason");
        if (!"CUSTOMER".equals(required(body,"cancelledBy")) || reason!=null && reason.length()>500)
            throw invalid("Invalid cancellation.");
        var current = lock(order);
        String id = optional(body,"bookingId");
        var result = new LinkedHashMap<String,Object>();
        result.put("orderId",order.orderId());
        result.put("bookingId",current.bookingId());
        if (current.bookingId()==null) {
            if (id!=null || current.quote()==null) {
                result.put("decision","OUTCOME_UNKNOWN");
                return result;
            }
            var capture = payment(body.path("payment"),current.quote());
            if (current.payment()==null) {
                if (capture.amountMinor()!=current.quote().amountMinor() || !"USD".equals(capture.currency())) {
                    result.put("decision","OUTCOME_UNKNOWN");
                    return result;
                }
                bindPayment(order,capture,customer);
                reject(order,current.quote(),customer,capture,"ERR_CANCELLED_BEFORE_CREATE",reason);
                current = lock(order);
            }
            if (!customer.equals(current.customerId()) || !capture.equals(current.payment()))
                throw invalid("Cancellation capture or owner does not match.");
            if ("ERR_CANCELLED_BEFORE_CREATE".equals(current.rejectionCode())) {
                result.put("decision","TERMINAL_REJECTION");
                result.put("revision",current.revision());
                result.put("rejectionCode",current.rejectionCode());
                result.put("paymentDecision",current.decision());
            } else {
                result.put("decision","OUTCOME_UNKNOWN");
            }
            return result;
        }
        if (!customer.equals(current.customerId()) || id!=null && !current.bookingId().equals(id)
                || id==null && !payment(body.path("payment"),current.quote()).equals(current.payment()))
            throw invalid("Cancellation owner or capture does not match.");
        if ("CANCELLED_BY_PROVIDER".equals(current.state())) {
            result.put("decision","REJECTED");
            result.put("error",new Failure("ERR_ALREADY_CANCELLED","The provider already cancelled the booking."));
            return result;
        }
        transition(order,current,false,"CUSTOMER",reason);
        result.put("decision","ACCEPTED");
        result.put("bookingStatus","CANCELLED_BY_CUSTOMER");
        return result;
    }

    private void reject(Order order, Quote quote, String customer, Payment capture, String code, String reason) {
        db.update("UPDATE reservation_order SET rejection_code=? WHERE origin=? AND order_id=?",
                code,order.originSquadId(),order.orderId());
        String actor = "ERR_CANCELLED_BEFORE_CREATE".equals(code) ? "CUSTOMER" : null;
        outcome(order,quote,customer,null,1,"REJECTED",actor,
                new Decision("REFUND",UUID.randomUUID().toString(),capture.amountMinor(),capture.currency()),
                reason==null ? code : reason);
        enqueue(order,"INVENTORY_RELEASE",1,Map.of("country",quote.offer().country(),"allocationId",allocation(order)));
    }

    private void outcome(Order order, Quote quote, String customer, String booking, int revision, String state,
                        String actor, Decision decision, String reason) {
        db.update("""
                UPDATE reservation_order SET state=?,revision=?,decision=?::jsonb
                WHERE origin=? AND order_id=?
                """,state,revision,encode(decision),order.originSquadId(),order.orderId());
        db.update("""
                INSERT INTO booking_payment_action(action_id,origin,order_id,booking_id,action,amount_minor,currency)
                VALUES (?,?,?,?,?,?,?)
                """,decision.paymentActionId(),order.originSquadId(),order.orderId(),booking,decision.action(),
                decision.amountMinor(),decision.currency());
        var stay = quote.terms().stay();
        var event = new LinkedHashMap<String,Object>();
        event.put("originSquadId",order.originSquadId());
        event.put("orderId",order.orderId());
        event.put("bookingId",booking);
        event.put("revision",revision);
        event.put("customerId",customer);
        event.put("providerId",stay.providerId());
        event.put("providerName",quote.offer().providerName());
        event.put("roomName",quote.offer().roomName());
        event.put("checkInDate",stay.checkIn().toString());
        event.put("checkOutDate",stay.checkOut().toString());
        event.put("bookingStatus",state);
        if (actor!=null) event.put("decidedByRole",actor);
        event.put("paymentDecision",decision);
        event.put("reviewEligibleFrom",state.equals("CONFIRMED") ? stay.checkIn().toString() : null);
        event.put("reason",reason);
        event.put("decidedAt",Instant.now().toString());
        enqueue(order,"BOOKING_OUTCOME",revision,event);
    }

    private void enqueue(Order order, String kind, int revision, Object payload) {
        db.update("""
                INSERT INTO booking_outbox(event_id,origin,order_id,kind,revision,payload) VALUES (?,?,?,?,?,?::jsonb)
                """,UUID.randomUUID().toString(),order.originSquadId(),order.orderId(),kind,revision,encode(payload));
    }

    private record Settlement(long revision, JsonNode payload, boolean samePayload) {}

    @Transactional
    public void settlement(JsonNode body) {
        settlement(body, null);
    }

    @Transactional
    public void settlement(JsonNode body, Instant occurredAt) {
        var order = order(body);
        var current = find(order,true);
        String actionId = required(body,"paymentActionId");
        var amount = body.path("amountMinor");
        var revision = body.path("settlementRevision");
        if (current==null || !amount.isIntegralNumber() || !amount.canConvertToLong()
                || !revision.isIntegralNumber() || !revision.canConvertToLong() || revision.asLong()<1
                || !body.has("bookingId")) throw invalid("Settlement does not match a decision.");
        long rev = revision.asLong();
        var action = required(body,"action");
        var match = db.query("""
                SELECT revision,payload,payload = ?::jsonb FROM booking_payment_action WHERE action_id=? AND origin=? AND order_id=?
                AND booking_id IS NOT DISTINCT FROM ?::text AND action=? AND amount_minor=? AND currency=? FOR UPDATE
                """, (rs,i)->new Settlement(rs.getLong(1),decode(rs.getString(2),JsonNode.class),rs.getBoolean(3)),
                encode(body),actionId,order.originSquadId(),order.orderId(),optional(body,"bookingId"),action,
                amount.asLong(),required(body,"currency")).stream().findFirst()
                .orElseThrow(()->invalid("Settlement does not match a decision."));
        if (rev < match.revision()) return;
        boolean release = "RELEASE".equals(action);
        boolean currentAction = current.bookingId() != null && current.decision() != null
                && current.decision().paymentActionId().equals(actionId);
        if (rev == match.revision()) {
            if (!match.samePayload())
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Settlement revision was reused with a different result.");
            // The original occurrence time was missing from older snapshots. An exact replay can supply it
            // without changing the outcome, replacing an existing timestamp, or accepting an older result.
            if (occurredAt != null && !release && currentAction
                    && "FAILED".equals(optional(body.path("customerRefund"), "status"))) {
                db.update("""
                        UPDATE booking_workflow SET snapshot=snapshot || jsonb_build_object('refundUpdatedAt', ?::text)
                        WHERE booking_id=? AND status='CANCELLED' AND snapshot->>'paymentStatus'='FAILED'
                          AND snapshot->>'refundUpdatedAt' IS NULL
                        """, occurredAt.toString(), current.bookingId());
            }
            return;
        }
        if (release && (body.has("customerRefund") || body.has("providerRecovery"))
                || !release && (body.has("releaseResult") || !Set.of("NOT_REQUIRED","PENDING","SUCCEEDED","FAILED")
                        .contains(required(body.path("providerRecovery"),"status"))))
            throw invalid("Invalid settlement result.");
        var result = body.path(release ? "releaseResult" : "customerRefund");
        String status = switch (required(result,"status")) {
            case "SUCCEEDED" -> release ? "RELEASED" : "REFUNDED";
            case "FAILED" -> "FAILED";
            case "PENDING" -> release ? "HELD" : "REFUND_PENDING";
            default -> throw invalid("Unrecognized settlement status.");
        };
        if (match.payload()!=null) {
            String old = optional(match.payload().path(release ? "releaseResult" : "customerRefund"),"status");
            if (("SUCCEEDED".equals(old) && !"SUCCEEDED".equals(optional(result,"status")))
                    || ("FAILED".equals(old) && "PENDING".equals(optional(result,"status"))))
                throw invalid("Settlement status regressed.");
        }
        db.update("UPDATE booking_payment_action SET payload=?::jsonb,revision=? WHERE action_id=?",encode(body),rev,actionId);
        if (currentAction) {
            var fields = new LinkedHashMap<String,Object>();
            fields.put("paymentStatus",status);
            fields.put("refundFailureReason","FAILED".equals(status) && !release ? optional(result,"failureCode") : null);
            if (!release) {
                fields.put("refundAmount", BigDecimal.valueOf(amount.asLong(), 2));
                fields.put("refundUpdatedAt", occurredAt == null ? Instant.now() : occurredAt);
            }
            db.update("UPDATE booking_workflow SET snapshot=snapshot || ?::jsonb WHERE booking_id=?",encode(fields),current.bookingId());
        }
    }

    void release(JsonNode payload) {
        property("release",payload,Void.class);
    }
}
