package squad10.group20.providerproperty;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import squad10.group20.providerproperty.config.ProviderAccess;
import squad10.group20.providerproperty.config.ProviderAccess.Provider;
import squad10.group20.providerproperty.controller.CatalogueController;
import squad10.group20.providerproperty.controller.CatalogueErrors;
import squad10.group20.providerproperty.service.CatalogueService;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class CatalogueHttpTest {
    @Test void preflightNeedsNoTokenButActualRequestDoes() {
        var access = new ProviderAccess("http://localhost:1", "http://localhost:5173");
        var request = new MockHttpServletRequest("OPTIONS", "/api/catalogue/JP/branches");
        request.addHeader("Origin", "http://localhost:5173");
        request.addHeader("Access-Control-Request-Method", "POST");
        assertTrue(access.preHandle(request, new MockHttpServletResponse(), new Object()));
        var actual = new MockHttpServletRequest("POST", "/api/catalogue/JP/branches");
        var error = assertThrows(org.springframework.web.server.ResponseStatusException.class,
                () -> access.preHandle(actual, new MockHttpServletResponse(), new Object()));
        assertEquals(401, error.getStatusCode().value());
    }

    @Test void validationAndAccessErrorsHaveMessages() throws Exception {
        var access = new ProviderAccess("http://localhost:1", "http://localhost:5173");
        var mvc = MockMvcBuilders.standaloneSetup(new CatalogueController(mock(CatalogueService.class)))
                .setControllerAdvice(new CatalogueErrors()).build();
        var owner = new Provider("owner", "Name", "PROVIDER_RECEPTIONIST", "HOTEL", null);
        mvc.perform(post("/api/catalogue/JP/branches").requestAttr("catalogueProvider", owner)
                .contentType("application/json").content("{\"name\":\"\",\"address\":\"a\",\"cityCode\":\"JP-TYO\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").isNotEmpty())
                .andExpect(jsonPath("$.errors[0].field").value("name"));
        var secured = MockMvcBuilders.standaloneSetup(new CatalogueController(mock(CatalogueService.class)))
                .addInterceptors(access).setControllerAdvice(new CatalogueErrors()).build();
        secured.perform(get("/api/catalogue/JP/branches"))
                .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.message").isNotEmpty());
    }
}
