package squad10.group20.providerproperty;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.function.UnaryOperator;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import squad10.group20.providerproperty.dto.Catalogue.*;
import squad10.group20.providerproperty.service.PolicyVerification;
import static org.junit.jupiter.api.Assertions.*;

class PolicyVerificationTest {
    private final HistoricalPolicy policy = new HistoricalPolicy("policy", 1, "provider", "JP-TYO",
            new BigDecimal("12.5"), LocalDate.parse("2026-12-01"), LocalDate.parse("2026-12-31"), true, "Asia/Tokyo");

    private DiscountEvidence evidence(String sentAt, long discount, long total) {
        return new DiscountEvidence("JP", "room", "provider", "policy", 1L, new BigDecimal("12.5"), "Asia/Tokyo",
                "PREMIUM", Instant.parse("2027-02-01T00:00:00Z"), Instant.parse(sentAt), 1004L, discount, total);
    }

    @Test void honorsSubmissionDateAndChecksAmounts() {
        assertTrue(PolicyVerification.matches(policy, evidence("2026-12-31T14:59:59Z", 126, 878)));
        assertFalse(PolicyVerification.matches(policy, evidence("2026-12-31T15:00:00Z", 126, 878)));
        assertFalse(PolicyVerification.matches(policy, evidence("2026-12-31T14:59:59Z", 125, 879)));
    }

    private static DiscountEvidence change(DiscountEvidence e, String provider, String policy, Long revision, String percentage,
            String zone, String tier, String validUntil, Long subtotal) {
        return new DiscountEvidence(e.country(), e.roomId(), provider, policy, revision, percentage == null ? null : new BigDecimal(percentage),
                zone, tier, validUntil == null ? null : Instant.parse(validUntil), e.sentAt(), subtotal, e.discountMinor(), e.totalMinor());
    }

    static Stream<UnaryOperator<DiscountEvidence>> wrongEvidence() {
        String until = "2027-02-01T00:00:00Z";
        return Stream.of(
                e -> change(e, "another", "policy", 1L, "12.5", "Asia/Tokyo", "PREMIUM", until, 1004L),
                e -> change(e, "provider", "another", 1L, "12.5", "Asia/Tokyo", "PREMIUM", until, 1004L),
                e -> change(e, "provider", "policy", 2L, "12.5", "Asia/Tokyo", "PREMIUM", until, 1004L),
                e -> change(e, "provider", "policy", 1L, "12.6", "Asia/Tokyo", "PREMIUM", until, 1004L),
                e -> change(e, "provider", "policy", 1L, null, "Asia/Tokyo", "PREMIUM", until, 1004L),
                e -> change(e, "provider", "policy", 1L, "12.5", "Asia/Seoul", "PREMIUM", until, 1004L),
                e -> change(e, "provider", "policy", 1L, "12.5", "Asia/Tokyo", "STANDARD", until, 1004L),
                e -> change(e, "provider", "policy", 1L, "12.5", "Asia/Tokyo", "PREMIUM", null, 1004L),
                // At the very moment it ends, the membership is over.
                e -> change(e, "provider", "policy", 1L, "12.5", "Asia/Tokyo", "PREMIUM", e.sentAt().toString(), 1004L),
                e -> change(e, "provider", "policy", 1L, "12.5", "Asia/Tokyo", "PREMIUM", until, null),
                e -> change(e, "provider", "policy", 1L, "12.5", "Asia/Tokyo", "PREMIUM", until, -1004L));
    }

    @ParameterizedTest @MethodSource("wrongEvidence")
    void oneWrongDetailIsEnoughToRefuseTheDiscount(UnaryOperator<DiscountEvidence> change) {
        var good = evidence("2026-12-20T00:00:00Z", 126, 878);
        assertTrue(PolicyVerification.matches(policy, good));
        assertFalse(PolicyVerification.matches(policy, change.apply(good)));
    }

    @Test void aPackageCountsOnlyBetweenItsFirstAndLastDay() {
        assertFalse(PolicyVerification.matches(policy, evidence("2026-11-30T14:59:59Z", 126, 878)));
        assertTrue(PolicyVerification.matches(policy, evidence("2026-11-30T15:00:00Z", 126, 878)));
        var ended = new HistoricalPolicy("policy", 1, "provider", "JP-TYO", new BigDecimal("12.5"), null, null, false, "Asia/Tokyo");
        assertFalse(PolicyVerification.matches(ended, evidence("2026-12-20T00:00:00Z", 126, 878)));
        assertFalse(PolicyVerification.matches(null, evidence("2026-12-20T00:00:00Z", 126, 878)));
    }
}
