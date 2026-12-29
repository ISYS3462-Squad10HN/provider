package squad10.group20.providerproperty.dto;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class Catalogue {
    private Catalogue() {}

    public record ProviderInput(@NotBlank @Pattern(regexp="RESORT|HOTEL|MOTEL_HOSTEL|HOMESTAY") String category) {}
    public record ProviderView(String providerId, String name, String category, String logoUrl) {}

    public record BranchInput(@NotBlank @Size(max=120) String name,
            @NotBlank @Size(max=500) String address,
            @NotBlank @Pattern(regexp="[A-Z]{2}-[A-Z]{3}") String cityCode) {}
    public record Branch(String branchId, String name, String address, String cityCode, String currency) {}

    public record RoomInput(@NotBlank @Size(max=120) String name,
            @NotBlank @Pattern(regexp="BUNK_BED|SINGLE_TWIN_BED|DOUBLE_BED") String roomType,
            @Size(max=4000) String description, @NotNull Boolean sharedOnPartnerSites,
            @NotNull @Min(0) @Max(10_000) Integer listedQuantity, @NotNull @Min(1) @Max(100) Integer maxGuests,
            @NotNull @DecimalMin("0") @Digits(integer=12, fraction=4) BigDecimal nightlyPrice,
            @NotBlank @Pattern(regexp="JPY|KRW") String currency,
            @NotNull List<@NotNull @Pattern(regexp="FREE_WIFI|KITCHEN|WASHING_MACHINE|PETS_ALLOWED") String> amenities,
            @Size(max=64) String policyId) {}
    public record Room(String roomId, String branchId, String name, String roomType, String description,
            boolean sharedOnPartnerSites, int listedQuantity, int maxGuests, BigDecimal nightlyPrice,
            String currency, List<String> amenities, String policyId, List<Image> images) {}

    public record PolicyInput(@NotBlank @Size(max=120) String packageName, @Size(max=4000) String description,
            @NotNull @DecimalMin(value="0", inclusive=false) @DecimalMax("100") @Digits(integer=3, fraction=4)
            BigDecimal discountPercentage, LocalDate startsOn, LocalDate endsOn, @NotNull Boolean active) {}
    public record PolicyRooms(@NotNull List<@NotBlank String> roomIds) {}
    public record Policy(String policyId, String packageName, String description, BigDecimal discountPercentage,
            LocalDate startsOn, LocalDate endsOn, boolean active, Instant createdAt, Instant endedAt, long revision) {}

    public record DiscountEvidence(String country, String roomId, String providerId, String policyId, Long revision,
            BigDecimal percentage, String timeZone, String membershipTier, Instant membershipValidUntil, Instant sentAt,
            Long subtotalMinor, Long discountMinor, Long totalMinor) {}

    public record HistoricalPolicy(String policyId, long revision, String providerId, String cityCode,
            BigDecimal percentage, LocalDate startsOn, LocalDate endsOn, boolean active, String timeZone) {}

    public record RoomPolicy(String roomId, String providerId, String cityCode, String policyId,
            Long revision, String packageName, BigDecimal percentage, LocalDate startsOn, LocalDate endsOn,
            boolean active, String timeZone, BigDecimal nightlyPrice, String currency) {}

    public record ArchivedRoom(String roomId, String name, String branchId, String branchName,
            int listedQuantity, String coverPhoto, Instant archivedAt) {}

    public record Image(String imageId, String url, String caption, UUID uploadId) {
        public Image(String imageId, String url, String caption) { this(imageId, url, caption, null); }
    }
    public record ImageOrder(@NotBlank String imageId, @Size(max=500) String caption) {}
    public record ImageUpload(@NotNull byte[] content, @NotBlank String contentType, @Size(max=500) String caption,
            UUID uploadId, String replacesImageId) {
        public ImageUpload(byte[] content, String contentType, String caption) {
            this(content, contentType, caption, null, null);
        }
    }
    public record Media(byte[] content, String contentType) {}
    public record InventoryDay(@NotNull LocalDate date, @NotNull @Min(0) Integer availableQuantity) {}
}
