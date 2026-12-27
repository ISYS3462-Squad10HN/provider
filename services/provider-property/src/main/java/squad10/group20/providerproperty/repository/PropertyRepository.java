package squad10.group20.providerproperty.repository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import squad10.group20.providerproperty.dto.PropertyMessages.Listing;
import squad10.group20.providerproperty.dto.PropertyMessages.Market;

public interface PropertyRepository {
    boolean bindRequest(String operation, String key, String hash);
    Optional<Market> market(String country, String cityCode);
    java.util.Map<String, Integer> keywordScores(String country, String cityCode, String term);
    List<Market> markets(String country);
    List<String> countriesForProvider(String providerId);
    List<Listing> listings(String country, String cityCode, String providerId, String roomId,
                           LocalDate checkIn, LocalDate checkOut);
}
