package squad10.group20.providerproperty.service;

import squad10.group20.providerproperty.dto.PropertyMessages.RoomsReply;
import squad10.group20.providerproperty.dto.PropertyMessages.RoomsRequest;
import squad10.group20.providerproperty.dto.PropertyMessages.SearchReply;
import squad10.group20.providerproperty.dto.PropertyMessages.SearchRequest;

public interface PropertyService {
    boolean bindRequest(String operation, String key, String payload);
    SearchReply search(SearchRequest request);
    RoomsReply rooms(RoomsRequest request);
}
