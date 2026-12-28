package squad10.group20.booking.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import squad10.group20.booking.dto.Booking.*;
import squad10.group20.booking.repository.BookingRepository;

@Service
public class BookingServiceImpl implements BookingService {
    private final BookingRepository repository;
    private final BookingGateway gateway;

    public BookingServiceImpl(BookingRepository repository, BookingGateway gateway) {
        this.repository = repository;
        this.gateway = gateway;
    }

    @Transactional
    public View create(String authorization, DraftInput input) {
        Membership membership = gateway.membership(authorization, input.orderId());
        long nights = ChronoUnit.DAYS.between(input.checkIn(), input.checkOut());
        if (nights < 1 || nights > 30 || input.quantity() < 1 || input.quantity() > 100)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid stay or quantity.");
        var existing = repository.findOrder(membership.customerId(), input.orderId());
        if (existing.isPresent()) {
            View view = sameOrder(existing.get(), input);
            return refresh(membership, owned(membership, view.bookingId()), Instant.now());
        }
        Instant now = Instant.now();
        RoomPolicy policy = gateway.policy(input.country(), input.roomId(), now);
        long subtotal = subtotal(policy, nights, input.quantity());
        Discount discount = Discounts.apply(subtotal, policy, membership, now);
        long amount = discount == null ? 0 : discount.amountMinor();
        View view = new View(UUID.randomUUID().toString(), input.orderId(), input.country(), input.roomId(),
                policy.providerId(), input.checkIn(), input.checkOut(), input.quantity(), "DRAFT", 1,
                subtotal, amount, subtotal - amount, policy.currency(), discount, null, null);
        if (!repository.insert(membership.customerId(), view))
            return refresh(membership, owned(membership, sameOrder(
                    repository.findOrder(membership.customerId(), input.orderId()).orElseThrow(), input).bookingId()), Instant.now());
        return view;
    }

    @Transactional
    public View get(String authorization, String bookingId) {
        Membership membership = gateway.membership(authorization, null);
        View view = owned(membership, bookingId);
        return refresh(membership, view, Instant.now());
    }

    @Transactional
    public Confirmation confirm(String authorization, String bookingId, Confirm input) {
        Membership membership = gateway.membership(authorization, null);
        View view = owned(membership, bookingId);
        if ("SENT".equals(view.status())) return new Confirmation(true, view);
        Membership orderMembership = gateway.membership(authorization, view.orderId());
        if (!membership.customerId().equals(orderMembership.customerId()))
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        membership = orderMembership;
        Instant sentAt = Instant.now();
        View refreshed = refresh(membership, view, sentAt);
        if (refreshed.version() != input.version() || !input.acceptCurrentPrice())
            return new Confirmation(false, refreshed);
        Discount discount = refreshed.discount();
        if (discount != null) {
            discount = new Discount(discount.policyId(), discount.revision(), discount.percentage(), discount.startsOn(),
                    discount.endsOn(), discount.timeZone(), membership.membershipValidUntil(), discount.amountMinor());
        }
        View sent = new View(refreshed.bookingId(), refreshed.orderId(), refreshed.country(), refreshed.roomId(),
                refreshed.providerId(), refreshed.checkIn(), refreshed.checkOut(), refreshed.quantity(), "SENT",
                refreshed.version() + 1, refreshed.subtotalMinor(), refreshed.discountMinor(), refreshed.totalMinor(),
                refreshed.currency(), discount, null, sentAt);
        repository.update(membership.customerId(), sent);
        repository.enqueue(new Submission(sent, membership.customerId(), Discounts.premium(membership, sentAt) ? "PREMIUM" : "STANDARD"));
        return new Confirmation(true, sent);
    }

    private View owned(Membership membership, String id) {
        return repository.find(membership.customerId(), id, true)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    private View refresh(Membership membership, View view, Instant at) {
        if (!"DRAFT".equals(view.status())) return view;
        RoomPolicy current = gateway.policy(view.country(), view.roomId(), at);
        if (!view.providerId().equals(current.providerId()))
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Room provider changed.");
        if (view.discount() == null) return view;
        String reason = Discounts.invalidReason(view.discount(), current, membership, at);
        if (reason == null) return view;
        View updated = new View(view.bookingId(), view.orderId(), view.country(), view.roomId(), view.providerId(),
                view.checkIn(), view.checkOut(), view.quantity(), "DRAFT", view.version() + 1,
                view.subtotalMinor(), 0, view.subtotalMinor(), view.currency(), null, Discounts.notification(reason), null);
        repository.update(membership.customerId(), updated);
        return updated;
    }

    private View sameOrder(View view, DraftInput input) {
        if (!view.country().equals(input.country()) || !view.roomId().equals(input.roomId())
                || !view.checkIn().equals(input.checkIn()) || !view.checkOut().equals(input.checkOut())
                || view.quantity() != input.quantity())
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Order ID reused with different details.");
        return view;
    }

    private long subtotal(RoomPolicy policy, long nights, int quantity) {
        int scale = switch (policy.currency()) {
            case "JPY", "KRW" -> 0;
            case "USD" -> 2;
            default -> throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Unsupported currency.");
        };
        try {
            BigDecimal minor = policy.nightlyPrice().movePointRight(scale).setScale(0, RoundingMode.UNNECESSARY);
            if (minor.signum() < 0) throw new ArithmeticException();
            return minor.multiply(BigDecimal.valueOf(nights)).multiply(BigDecimal.valueOf(quantity)).longValueExact();
        } catch (ArithmeticException e) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Invalid room price.");
        }
    }
}
