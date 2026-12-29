package squad10.group20.providerproperty.service;

import java.time.LocalDate;
import squad10.group20.providerproperty.dto.PropertyMessages.ProviderDetail;
import squad10.group20.providerproperty.dto.PropertyMessages.RoomsReply;
import squad10.group20.providerproperty.dto.PropertyMessages.RoomsRequest;
import squad10.group20.providerproperty.dto.PropertyMessages.SearchReply;
import squad10.group20.providerproperty.dto.PropertyMessages.SearchRequest;

public interface PropertyService {
    ProviderDetail providerDetail(String providerId, String city, LocalDate checkIn, LocalDate checkOut,
            int adults, int children, int rooms);
    boolean bindRequest(String operation, String key, String payload);
    SearchReply search(SearchRequest request);
    RoomsReply rooms(RoomsRequest request);
}
