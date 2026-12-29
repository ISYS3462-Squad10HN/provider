package squad10.group20.providerproperty.controller;

import java.math.BigDecimal;
import squad10.group20.providerproperty.dto.PropertyMessages.ProviderDetail;
import java.time.LocalDate;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import com.fasterxml.jackson.annotation.JsonInclude;
import squad10.group20.providerproperty.dto.PropertyMessages.SearchRequest;
import squad10.group20.providerproperty.service.CatalogueService;
import squad10.group20.providerproperty.service.PropertyService;

@RestController
@RequestMapping("/api")
public class RoomSearchController {
    private final PropertyService property;
    private final CatalogueService catalogue;

    public RoomSearchController(PropertyService property, CatalogueService catalogue) {
        this.property = property;
        this.catalogue = catalogue;
    }

    record City(String id, String name) {}
    record Result(String providerId, String providerName, String category, String logoUrl, String city,
                  String countryCode, List<String> roomTypes, List<String> amenities, int roomsFree,
                  BigDecimal fromPrice, String currency) {}
    record Page(List<Result> items, @JsonInclude(JsonInclude.Include.ALWAYS) String nextCursor, boolean partial) {}

    @GetMapping("/cities")
    public List<City> cities(@RequestParam String country) {
        return catalogue.markets(country).stream().map(m -> new City(m.cityCode(), m.name())).toList();
    }

    @GetMapping("/search/providers/{providerId}")
    public ProviderDetail providerDetail(@PathVariable String providerId, @RequestParam String city,
            @RequestParam LocalDate checkIn, @RequestParam LocalDate checkOut,
            @RequestParam int adults, @RequestParam int children, @RequestParam int rooms) {
        return property.providerDetail(providerId, city, checkIn, checkOut, adults, children, rooms);
    }

    @GetMapping("/search/rooms")
    public org.springframework.http.ResponseEntity<?> search(@RequestParam String country, @RequestParam String city,
            @RequestParam LocalDate checkIn, @RequestParam LocalDate checkOut,
            @RequestParam int adults, @RequestParam int children, @RequestParam int rooms,
            @RequestParam(required = false) String q, @RequestParam(required = false) List<String> roomTypes,
            @RequestParam(required = false) List<String> categories, @RequestParam(required = false) List<String> amenities,
            @RequestParam(required = false) String cursor) {
        var result = property.search(new SearchRequest(null, q, city, country, city, roomTypes, categories,
                amenities, checkIn, checkOut, rooms, adults, children, cursor, 20));
        if (!"SUCCESS".equals(result.status())) {
            var error = result.error();
            var status = "ERR_SOURCE_UNAVAILABLE".equals(error.errorCode())
                    ? HttpStatus.SERVICE_UNAVAILABLE : HttpStatus.BAD_REQUEST;
            return org.springframework.http.ResponseEntity.status(status).body(error);
        }
        var items = result.items().stream().map(p -> new Result(p.providerId(), p.providerName(),
                p.category(), p.logoUrl(), p.city(), p.country(), p.offeredRoomTypes(), p.amenities(),
                p.totalAvailableRooms(), p.startingPricePerNight(), "USD")).toList();
        return org.springframework.http.ResponseEntity.ok(new Page(items, result.nextCursor(), false));
    }
}
