package squad10.group20.booking.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import squad10.group20.booking.dto.Booking.*;

public final class Discounts {
    private Discounts() {}

    public static long amount(long subtotal, BigDecimal percentage) {
        if (subtotal < 0 || percentage == null || percentage.signum() <= 0 || percentage.compareTo(BigDecimal.valueOf(100)) > 0)
            throw new IllegalArgumentException("Invalid discount");
        return BigDecimal.valueOf(subtotal).multiply(percentage).divide(BigDecimal.valueOf(100), 0, RoundingMode.HALF_UP).longValueExact();
    }

    public static boolean premium(Membership membership, Instant at) {
        return membership != null && "PREMIUM".equals(membership.membershipTier())
                && membership.membershipValidUntil() != null && at.isBefore(membership.membershipValidUntil());
    }

    public static String invalidReason(Discount previous, RoomPolicy current, Membership membership, Instant at) {
        if (current == null || !java.util.Objects.equals(previous.policyId(), current.policyId())) return "DISCOUNT_CHANGED";
        if (!current.active()) return "DISCOUNT_CANCELLED";
        if (current.revision() == null || previous.revision() != current.revision()
                || !previous.timeZone().equals(current.timeZone())) return "DISCOUNT_CHANGED";
        LocalDate date = at.atZone(ZoneId.of(current.timeZone())).toLocalDate();
        if (current.endsOn() != null && date.isAfter(current.endsOn())) return "DISCOUNT_EXPIRED";
        if (current.startsOn() != null && date.isBefore(current.startsOn())) return "DISCOUNT_CHANGED";
        if (!premium(membership, at)) return "DISCOUNT_MEMBERSHIP_EXPIRED";
        return null;
    }

    public static Discount apply(long subtotal, RoomPolicy policy, Membership membership, Instant at) {
        if (policy == null || policy.policyId() == null || policy.revision() == null || !policy.active() || !premium(membership, at)) return null;
        LocalDate date = at.atZone(ZoneId.of(policy.timeZone())).toLocalDate();
        if (policy.startsOn() != null && date.isBefore(policy.startsOn()) || policy.endsOn() != null && date.isAfter(policy.endsOn())) return null;
        return new Discount(policy.policyId(), policy.revision(), policy.percentage(), policy.startsOn(), policy.endsOn(),
                policy.timeZone(), membership.membershipValidUntil(), amount(subtotal, policy.percentage()));
    }

    public static Notification notification(String code) {
        String message = switch (code) {
            case "DISCOUNT_CHANGED" -> "The discount policy has changed. The previous discount was removed and the booking price was updated.";
            case "DISCOUNT_EXPIRED" -> "Your discount has expired. The discount was removed and the booking price was updated.";
            case "DISCOUNT_CANCELLED" -> "The provider cancelled this discount. The discount was removed and the booking price was updated.";
            case "DISCOUNT_MEMBERSHIP_EXPIRED" -> "Your Premium membership is no longer valid. The discount was removed and the booking price was updated.";
            default -> throw new IllegalArgumentException("Unknown notification");
        };
        return new Notification(code, message);
    }
}
