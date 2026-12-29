package squad10.group20.booking.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import jakarta.validation.constraints.*;

public final class Booking {
    private Booking() {}

    public record DraftInput(@NotBlank @Size(max=64) String orderId,
            @Pattern(regexp="JP|KR") @NotNull String country, @NotBlank @Size(max=64) String roomId,
            @NotNull LocalDate checkIn, @NotNull LocalDate checkOut, @Min(1) @Max(100) int quantity) {}
    public record Confirm(@Min(1) long version, boolean acceptCurrentPrice) {}
    public record Membership(String customerId, String orderId, String membershipTier, Instant membershipValidUntil) {}
    public record RoomPolicy(String roomId, String providerId, String cityCode, String policyId, Long revision,
            String packageName, BigDecimal percentage, LocalDate startsOn, LocalDate endsOn,
            boolean active, String timeZone, BigDecimal nightlyPrice, String currency) {}
    public record Discount(String policyId, long revision, BigDecimal percentage, LocalDate startsOn,
            LocalDate endsOn, String timeZone, Instant membershipValidUntil, long amountMinor) {}
    public record Notification(String code, String message) {}
    public record View(String bookingId, String orderId, String country, String roomId, String providerId,
            LocalDate checkIn, LocalDate checkOut, int quantity, String status, long version,
            long subtotalMinor, long discountMinor, long totalMinor, String currency,
            Discount discount, Notification notification, Instant sentAt) {}
    public record Submission(View booking, String customerId, String membershipTier) {}
}
