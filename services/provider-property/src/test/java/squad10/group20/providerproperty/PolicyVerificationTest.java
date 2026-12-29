package squad10.group20.providerproperty;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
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
}
