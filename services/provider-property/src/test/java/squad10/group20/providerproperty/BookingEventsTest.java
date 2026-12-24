package squad10.group20.providerproperty;

import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.ObjectMapper;
import squad10.group20.providerproperty.controller.BookingEventsKafkaController;
import squad10.group20.providerproperty.dto.BookingStatusChanged;
import squad10.group20.providerproperty.repository.CatalogueRepository;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class BookingEventsTest {
    private final CatalogueRepository catalogue = mock(CatalogueRepository.class);
    private final BookingEventsKafkaController events = new BookingEventsKafkaController(catalogue, new ObjectMapper());

    private void receive(String value) {
        events.changed(new ConsumerRecord<>("pp.booking.status-events", 0, 0, "b1", value));
    }

    @Test void savesTheStatusInTheCountryOfTheRoom() {
        receive("""
                {"bookingId":"b1","roomId":"r1","countryCode":"KR","bookingStatus":"PENDING_APPROVAL","revision":1}""");
        verify(catalogue).saveBookingStatus("KR", new BookingStatusChanged("b1", "r1", "KR", "PENDING_APPROVAL", 1L));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "not json",
            "null",
            "{\"roomId\":\"r1\",\"countryCode\":\"JP\",\"bookingStatus\":\"CONFIRMED\",\"revision\":1}",
            "{\"bookingId\":\"b1\",\"roomId\":\"r1\",\"countryCode\":\"VN\",\"bookingStatus\":\"CONFIRMED\",\"revision\":1}",
            "{\"bookingId\":\"b1\",\"roomId\":\"r1\",\"countryCode\":\"JP\",\"bookingStatus\":\"PENDING\",\"revision\":1}",
            "{\"bookingId\":\"b1\",\"roomId\":\"r1\",\"countryCode\":\"JP\",\"bookingStatus\":\"CONFIRMED\"}"})
    void refusesAnEventItCannotUse(String value) {
        assertThrows(RuntimeException.class, () -> receive(value));
        verifyNoInteractions(catalogue);
    }
}
