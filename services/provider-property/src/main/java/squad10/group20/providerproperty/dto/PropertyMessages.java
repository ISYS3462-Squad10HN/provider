package squad10.group20.providerproperty.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static com.fasterxml.jackson.annotation.JsonInclude.Include.ALWAYS;
import static com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL;

public final class PropertyMessages {
    private PropertyMessages() {}

    @JsonInclude(NON_NULL)
    public record SearchRequest(String matchMode, String q, String city, String country, String cityCode,
            List<String> roomTypes, List<String> categories, List<String> amenities,
            LocalDate checkInDate, LocalDate checkOutDate, Integer roomQuantity,
            Integer adults, Integer children, String cursor, Integer limit) {
        public static String recognizedMode(String mode) {
            return "EXACT".equals(mode) || "FULL_TEXT_V1".equals(mode) ? mode : null;
        }
    }

    @JsonInclude(NON_NULL)
    public record SearchReply(String matchMode, String status, List<ProviderSummary> items,
            @JsonInclude(ALWAYS) String nextCursor, boolean hasMore, Error error) {}

    @JsonInclude(NON_NULL)
    public record ProviderSummary(String providerId, String providerName, String category,
            String logoUrl, String city, String country, String cityCode, List<String> offeredRoomTypes,
            List<String> amenities, int totalAvailableRooms, BigDecimal startingPricePerNight) {}

    @JsonInclude(NON_NULL)
    public record RoomsRequest(String providerId, String roomId, LocalDate checkInDate,
            LocalDate checkOutDate, Integer roomQuantity, String cityCode) {
        public RoomsRequest(String providerId, String roomId, LocalDate checkInDate,
                LocalDate checkOutDate, Integer roomQuantity) {
            this(providerId, roomId, checkInDate, checkOutDate, roomQuantity, null);
        }
    }

    @JsonInclude(NON_NULL)
    public record RoomsReply(String status, String providerId, String providerName, String category,
            List<Room> rooms, Error error, String cityCode) {}

    @JsonInclude(NON_NULL)
    public record Room(String roomId, String branchId, String branchAddress, String roomName,
            String roomType, int availableQuantity, BigDecimal pricePerNight, List<String> amenities,
            List<String> images, @JsonInclude(ALWAYS) DiscountPolicy discountPolicy) {}

    public record DiscountPolicy(String policyId, String packageName, BigDecimal discountPercentage,
            String eligibleMembership, long revision, LocalDate startsOn, LocalDate endsOn, String timeZone) {
        public DiscountPolicy(String policyId, String packageName, BigDecimal discountPercentage, String eligibleMembership) {
            this(policyId, packageName, discountPercentage, eligibleMembership, 1, null, null, null);
        }
    }

    public record Error(String errorCode, String message) {}

    public record RequestHeaders(String correlationId, String idempotencyKey, String replyTo,
            String sentAt, String traceparent) {}

    public record ReplyHeaders(String correlationId, String traceparent) {}

    public record Market(String countryCode, String cityCode, String name, String timeZone) {}

    public record Photo(String url, String description) {}
    public record AvailableRoom(String id, String name, String type, List<String> amenities,
            int freeCount, int totalCount, BigDecimal nightlyPrice, String currency, List<Photo> photos,
            String branchAddress) {}
    public record ProviderDetail(String providerId, String providerName, String category,
            @JsonInclude(ALWAYS) String logoUrl, String city, String countryCode, List<AvailableRoom> rooms) {}

    public record Listing(String providerId, String providerName, String category, String logoUrl,
            String branchId, String address, String cityCode, String roomId, String roomName,
            String roomType, int listedQuantity, int availableQuantity, int maxGuests,
            BigDecimal price, String currency, List<String> amenities, List<Photo> photos, DiscountPolicy policy) {}
}
