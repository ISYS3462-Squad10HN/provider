package squad10.group20.providerproperty.service;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.*;
import org.springframework.web.server.ResponseStatusException;

@Component
public class BookingRoomGuard {
    private final RestClient client;
    private final String key;
    public BookingRoomGuard(@Value("${BOOKING_URL:http://localhost:8083}") String url,
            @Value("${BOOKING_INTERNAL_KEY:}") String key) {
        this.key = key;
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build());
        factory.setReadTimeout(Duration.ofSeconds(5));
        client = RestClient.builder().baseUrl(url).requestFactory(factory).build();
    }

    public void close(String owner, List<String> rooms) {
        change(owner, rooms, "/internal/room-archive");
    }

    public void reopen(String owner, List<String> rooms) {
        change(owner, rooms, "/internal/room-archive/reopen");
    }

    private void change(String owner, List<String> rooms, String path) {
        if (rooms.isEmpty()) return;
        try {
            client.post().uri(path).header("X-Internal-Key",key)
                    .body(Map.of("providerId",owner,"roomIds",rooms)).retrieve().toBodilessEntity();
        } catch (RestClientResponseException error) {
            if (error.getStatusCode().value() == 409)
                throw new CatalogueException(CatalogueException.Kind.CONFLICT,"Room has pending bookings.");
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"Booking checks unavailable.");
        } catch (RestClientException error) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"Booking checks unavailable.");
        }
    }
}
