package squad10.group20.providerproperty.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.ZoneId;
import java.util.Objects;
import squad10.group20.providerproperty.dto.Catalogue.*;

public final class PolicyVerification {
    private PolicyVerification() {}

    public static boolean matches(HistoricalPolicy policy, DiscountEvidence evidence) {
        if (policy == null || evidence == null || !policy.active() || evidence.sentAt() == null
                || !"PREMIUM".equals(evidence.membershipTier()) || evidence.membershipValidUntil() == null
                || !evidence.sentAt().isBefore(evidence.membershipValidUntil())
                || !Objects.equals(policy.providerId(), evidence.providerId())
                || !Objects.equals(policy.policyId(), evidence.policyId())
                || !Objects.equals(policy.revision(), evidence.revision())
                || !Objects.equals(policy.timeZone(), evidence.timeZone())
                || policy.percentage() == null || evidence.percentage() == null
                || policy.percentage().compareTo(evidence.percentage()) != 0
                || evidence.subtotalMinor() == null || evidence.discountMinor() == null || evidence.totalMinor() == null
                || evidence.subtotalMinor() < 0) return false;
        var date = evidence.sentAt().atZone(ZoneId.of(policy.timeZone())).toLocalDate();
        if (policy.startsOn() != null && date.isBefore(policy.startsOn()) || policy.endsOn() != null && date.isAfter(policy.endsOn()))
            return false;
        long discount = BigDecimal.valueOf(evidence.subtotalMinor()).multiply(policy.percentage())
                .divide(BigDecimal.valueOf(100), 0, RoundingMode.HALF_UP).longValueExact();
        return discount >= 0 && discount <= evidence.subtotalMinor() && discount == evidence.discountMinor()
                && evidence.subtotalMinor() - discount == evidence.totalMinor();
    }
}
