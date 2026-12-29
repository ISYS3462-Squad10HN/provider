package squad10.group20.booking.config;

import java.net.http.HttpClient;
import java.time.Duration;
import java.time.Instant;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;
import squad10.group20.booking.dto.Booking.*;
import squad10.group20.booking.service.BookingGateway;

@Component
public class HttpBookingGateway implements BookingGateway {
    private final RestClient client;
    private final String membershipUrl;
    private final String propertyUrl;
    private final String propertyToken;

    public HttpBookingGateway(@Value("${booking.membership-url:}") String membershipUrl,
            @Value("${booking.draft-policy-url:}") String propertyUrl, @Value("${booking.property-token:}") String propertyToken) {
        this.membershipUrl = membershipUrl;
        this.propertyUrl = propertyUrl;
        this.propertyToken = propertyToken;
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build());
        factory.setReadTimeout(Duration.ofSeconds(5));
        this.client = RestClient.builder().requestFactory(factory).build();
    }

    public Membership membership(String authorization, String orderId) {
        if (authorization == null || !authorization.startsWith("Bearer ") || authorization.length() <= 7)
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        if (membershipUrl.isBlank()) throw unavailable();
        try {
            var uri = org.springframework.web.util.UriComponentsBuilder.fromUriString(membershipUrl);
            if (orderId != null) uri.queryParam("orderId", orderId);
            Membership m = client.get().uri(uri.build().encode().toUri()).header("Authorization", authorization)
                    .retrieve().body(Membership.class);
            if (m == null || m.customerId() == null || m.customerId().isBlank()
                    || orderId != null && !orderId.equals(m.orderId())
                    || !("STANDARD".equals(m.membershipTier()) || "PREMIUM".equals(m.membershipTier()))) throw unavailable();
            return m;
        } catch (RestClientResponseException e) {
            if (e.getStatusCode().value() == 401 || e.getStatusCode().value() == 403)
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
            throw unavailable();
        } catch (RestClientException e) {
            throw unavailable();
        }
    }

    public RoomPolicy policy(String country, String roomId, Instant at) {
        if (propertyUrl.isBlank() || propertyToken.isBlank()) throw unavailable();
        try {
            RoomPolicy p = client.post().uri(propertyUrl).header("Authorization", "Bearer " + propertyToken)
                    .body(java.util.Map.of("country", country, "roomId", roomId, "at", at.toString()))
                    .retrieve().body(RoomPolicy.class);
            if (p == null || !roomId.equals(p.roomId()) || p.timeZone() == null || p.nightlyPrice() == null
                    || p.currency() == null || p.providerId() == null) throw unavailable();
            return p;
        } catch (RestClientResponseException e) {
            if (e.getStatusCode().value() == 404) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Room not found.");
            throw unavailable();
        } catch (RestClientException e) {
            throw unavailable();
        }
    }

    private ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Booking dependency unavailable.");
    }
}
