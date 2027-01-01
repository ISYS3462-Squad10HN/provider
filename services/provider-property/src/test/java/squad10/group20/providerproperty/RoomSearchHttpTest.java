package squad10.group20.providerproperty;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import squad10.group20.providerproperty.controller.CatalogueErrors;
import squad10.group20.providerproperty.repository.PropertyRepository;
import squad10.group20.providerproperty.service.PropertyServiceImpl;
import squad10.group20.providerproperty.service.UsdPrices;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import squad10.group20.providerproperty.controller.RoomSearchController;
import squad10.group20.providerproperty.dto.PropertyMessages.*;
import squad10.group20.providerproperty.service.CatalogueService;
import squad10.group20.providerproperty.service.PropertyService;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class RoomSearchHttpTest {
    @Test void mapsTheCityPickerAndPagedSearchContract() throws Exception {
        var property = mock(PropertyService.class);
        var catalogue = mock(CatalogueService.class);
        var mvc = MockMvcBuilders.standaloneSetup(new RoomSearchController(property, catalogue)).build();
        when(catalogue.markets("JP")).thenReturn(List.of(new Market("JP", "JP-TYO", "Tokyo", "Asia/Tokyo")));
        mvc.perform(get("/api/cities").param("country", "JP"))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].id").value("JP-TYO"));

        var request = new SearchRequest(null, null, "JP-TYO", "JP", "JP-TYO", null, null,
                List.of("KITCHEN", "FREE_WIFI"), LocalDate.parse("2027-01-10"), LocalDate.parse("2027-01-12"),
                1, 2, 0, "cursor", 20);
        var item = new ProviderSummary("p", "Hotel", "HOTEL", null, "Tokyo", "JP", "JP-TYO",
                List.of("DOUBLE_BED"), List.of("KITCHEN"), 3, BigDecimal.TEN);
        when(property.search(request)).thenReturn(new SearchReply(null, "SUCCESS", List.of(item), "next", true, null));
        mvc.perform(get("/api/search/rooms").param("country", "JP").param("city", "JP-TYO")
                .param("amenities", "KITCHEN,FREE_WIFI").param("cursor", "cursor")
                .param("checkIn", "2027-01-10").param("checkOut", "2027-01-12")
                .param("rooms", "1").param("adults", "2").param("children", "0"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].roomsFree").value(3))
                .andExpect(jsonPath("$.items[0].fromPrice").value(10))
                .andExpect(jsonPath("$.items[0].currency").value("USD"))
                .andExpect(jsonPath("$.nextCursor").value("next"));
    }

    @Test void providerDetailUsesTheSelectedMarketAndStay() throws Exception {
        var repository = mock(PropertyRepository.class);
        var property = new PropertyServiceImpl(repository, new UsdPrices(BigDecimal.TEN, BigDecimal.TEN));
        var mvc = MockMvcBuilders.standaloneSetup(new RoomSearchController(property, mock(CatalogueService.class)))
                .setControllerAdvice(new CatalogueErrors()).build();
        var in = LocalDate.parse("2027-01-10");
        var out = in.plusDays(2);
        var listing = new Listing("p", "Hotel", "HOTEL", null, "b", "Main Street", "JP-TYO", "r", "Suite",
                "DOUBLE_BED", 5, 2, 2, BigDecimal.TEN, "JPY", List.of("KITCHEN"),
                List.of(new Photo("/photo", "Window")), null);
        when(repository.market("JP", "JP-TYO")).thenReturn(Optional.of(new Market("JP", "JP-TYO", "Tokyo", "Asia/Tokyo")));
        when(repository.listings("JP", "JP-TYO", "p", null, in, out)).thenReturn(List.of(listing));
        var request = get("/api/search/providers/p").param("city", "JP-TYO")
                .param("checkIn", in.toString()).param("checkOut", out.toString())
                .param("adults", "2").param("children", "0");
        mvc.perform(request.param("rooms", "1")).andExpect(status().isOk())
                .andExpect(jsonPath("$.city").value("Tokyo")).andExpect(jsonPath("$.rooms[0].freeCount").value(2))
                .andExpect(jsonPath("$.rooms[0].totalCount").value(5)).andExpect(jsonPath("$.rooms[0].nightlyPrice").value(1))
                .andExpect(jsonPath("$.rooms[0].photos[0].description").value("Window"));
        mvc.perform(get("/api/search/providers/p").param("city", "JP-TYO").param("checkIn", in.toString())
                .param("checkOut", out.toString()).param("adults", "3").param("children", "0").param("rooms", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.rooms").isEmpty());
        mvc.perform(get("/api/search/providers/unknown").param("city", "JP-TYO").param("checkIn", in.toString())
                .param("checkOut", out.toString()).param("adults", "2").param("children", "0").param("rooms", "1"))
                .andExpect(status().isNotFound());
        verify(repository, never()).countriesForProvider(anyString());
    }

    /** The web app says "back in a moment" for an outage and shows the reason for a wrong search. */
    @Test void anOutageAndAWrongSearchAreDifferentAnswers() throws Exception {
        var property = mock(PropertyService.class);
        var mvc = MockMvcBuilders.standaloneSetup(new RoomSearchController(property, mock(CatalogueService.class))).build();
        var search = get("/api/search/rooms").param("country", "JP").param("city", "JP-TYO")
                .param("checkIn", "2027-01-10").param("checkOut", "2027-01-12").param("rooms", "1").param("adults", "2").param("children", "0");
        when(property.search(org.mockito.ArgumentMatchers.any())).thenReturn(
                new SearchReply(null, "FAILURE", List.of(), null, false, new squad10.group20.providerproperty.dto.PropertyMessages.Error("ERR_SOURCE_UNAVAILABLE", "Try again later.")),
                new SearchReply(null, "FAILURE", List.of(), null, false, new squad10.group20.providerproperty.dto.PropertyMessages.Error("ERR_INVALID_CURSOR", "Start again.")));
        mvc.perform(search).andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.errorCode").value("ERR_SOURCE_UNAVAILABLE"));
        mvc.perform(search).andExpect(status().isBadRequest()).andExpect(jsonPath("$.errorCode").value("ERR_INVALID_CURSOR"));
    }
}
