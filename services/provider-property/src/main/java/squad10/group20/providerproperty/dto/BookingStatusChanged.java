package squad10.group20.providerproperty.dto;

/**
 * What the Booking service publishes each time a booking changes. A higher revision is newer; statuses are those of
 * the CP-PP contract, and only PENDING_APPROVAL keeps a room from being archived.
 */
public record BookingStatusChanged(String bookingId, String roomId, String countryCode, String bookingStatus,
        Long revision) {}
