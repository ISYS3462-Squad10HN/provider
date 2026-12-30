package squad10.group20.providerproperty;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import squad10.group20.providerproperty.config.ProviderAccess;
import squad10.group20.providerproperty.config.ProviderAccess.Provider;
import squad10.group20.providerproperty.controller.CatalogueController;
import squad10.group20.providerproperty.controller.CatalogueErrors;
import squad10.group20.providerproperty.dto.Catalogue.Image;
import squad10.group20.providerproperty.dto.Catalogue.ImageUpload;
import squad10.group20.providerproperty.service.CatalogueException;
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

    @Test void refusalNamesTheFieldItIsAbout() throws Exception {
        var service = mock(CatalogueService.class);
        when(service.savePolicy(any(), any(), any(), any())).thenThrow(new CatalogueException(
                CatalogueException.Kind.CONFLICT, "Another package has this name.", "packageName"));
        var mvc = MockMvcBuilders.standaloneSetup(new CatalogueController(service)).setControllerAdvice(new CatalogueErrors()).build();
        mvc.perform(post("/api/catalogue/JP/policies")
                .requestAttr("catalogueProvider", new Provider("owner", "Name", "PROVIDER_RECEPTIONIST", "HOTEL", null))
                .contentType("application/json").content("{\"packageName\":\"Winter\",\"discountPercentage\":10,\"active\":true}"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.message").value("Another package has this name."))
                .andExpect(jsonPath("$.errors[0].field").value("packageName"));
    }

    @Test void packageRoomsAreSavedTogether() throws Exception {
        var service = mock(CatalogueService.class);
        var owner = new Provider("owner", "Name", "PROVIDER_RECEPTIONIST", "HOTEL", null);
        when(service.syncProvider("JP", owner)).thenReturn("owner");
        var mvc = MockMvcBuilders.standaloneSetup(new CatalogueController(service)).setControllerAdvice(new CatalogueErrors()).build();
        mvc.perform(put("/api/catalogue/JP/policies/p1/rooms").requestAttr("catalogueProvider", owner)
                .contentType("application/json").content("{\"roomIds\":[\"r1\",\"r2\"]}")).andExpect(status().isNoContent());
        verify(service).savePolicyRooms("JP", "owner", "p1", java.util.List.of("r1", "r2"));
        mvc.perform(put("/api/catalogue/JP/policies/p1/rooms").requestAttr("catalogueProvider", owner)
                .contentType("application/json").content("{}")).andExpect(status().isBadRequest());
    }

    @Test void validationAndAccessErrorsHaveMessages() throws Exception {
        var access = new ProviderAccess("http://localhost:1", "http://localhost:5173");
        var mvc = MockMvcBuilders.standaloneSetup(new CatalogueController(mock(CatalogueService.class)))
                .setControllerAdvice(new CatalogueErrors(), new squad10.group20.providerproperty.controller.RequestSizeErrors()).build();
        var owner = new Provider("owner", "Name", "PROVIDER_RECEPTIONIST", "HOTEL", null);
        mvc.perform(post("/api/catalogue/JP/branches").requestAttr("catalogueProvider", owner)
                .contentType("application/json").content("{\"name\":\"\",\"address\":\"a\",\"cityCode\":\"JP-TYO\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").isNotEmpty())
                .andExpect(jsonPath("$.errors[0].field").value("name"));
        mvc.perform(get("/api/catalogue/JP/rooms/r1/inventory").requestAttr("catalogueProvider", owner)
                .param("from", "invalid").param("to", "2026-12-23"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.errors[0].field").value("from"))
                .andExpect(jsonPath("$.message").isNotEmpty());
        mvc.perform(get("/api/catalogue/JP/rooms/r1/inventory").requestAttr("catalogueProvider", owner))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").isNotEmpty());
        var secured = MockMvcBuilders.standaloneSetup(new CatalogueController(mock(CatalogueService.class)))
                .addInterceptors(access).setControllerAdvice(new CatalogueErrors(), new squad10.group20.providerproperty.controller.RequestSizeErrors()).build();
        secured.perform(get("/api/catalogue/JP/branches"))
                .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.message").isNotEmpty());
    }

    @Test void roomPhotoUploadBindsTheRetryAndReplacementFields() throws Exception {
        var service = mock(CatalogueService.class);
        var mvc = MockMvcBuilders.standaloneSetup(new CatalogueController(service)).build();
        var owner = new Provider("owner", "Name", "PROVIDER_RECEPTIONIST", "HOTEL", null);
        var uploadId = UUID.randomUUID();
        when(service.syncProvider("JP", owner)).thenReturn(owner.id());
        when(service.addImage(eq("JP"), eq(owner.id()), eq("r1"), any(ImageUpload.class)))
                .thenReturn(new Image("photo-2", "https://images.example/photo-2", "Front", uploadId));

        mvc.perform(multipart("/api/catalogue/JP/rooms/r1/images")
                .file(new MockMultipartFile("file", "new.png", "image/png", new byte[]{1, 2}))
                .param("caption", "Front").param("uploadId", uploadId.toString())
                .param("replacesImageId", "photo-1").requestAttr("catalogueProvider", owner))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.uploadId").value(uploadId.toString()));

        var request = ArgumentCaptor.forClass(ImageUpload.class);
        verify(service).addImage(eq("JP"), eq(owner.id()), eq("r1"), request.capture());
        assertEquals(uploadId, request.getValue().uploadId());
        assertEquals("photo-1", request.getValue().replacesImageId());
        assertArrayEquals(new byte[]{1, 2}, request.getValue().content());
    }

    @Test void returnsAnExplicitCodeWhenAnUploadNeedsANewPlan() throws Exception {
        var service = mock(CatalogueService.class);
        var mvc = MockMvcBuilders.standaloneSetup(new CatalogueController(service))
                .setControllerAdvice(new CatalogueErrors()).build();
        var owner = new Provider("owner", "Name", "PROVIDER_RECEPTIONIST", "HOTEL", null);
        when(service.syncProvider("JP", owner)).thenReturn(owner.id());
        when(service.addImage(eq("JP"), eq(owner.id()), eq("r1"), any(ImageUpload.class)))
                .thenThrow(new CatalogueException(CatalogueException.Kind.CONFLICT,
                        "The photo to replace is no longer in this room.", null, "ROOM_PHOTO_UPLOAD_CHANGED"));

        mvc.perform(multipart("/api/catalogue/JP/rooms/r1/images")
                .file(new MockMultipartFile("file", "new.png", "image/png", new byte[]{1, 2}))
                .param("uploadId", UUID.randomUUID().toString())
                .param("replacesImageId", "old").requestAttr("catalogueProvider", owner))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ROOM_PHOTO_UPLOAD_CHANGED"));
    }
}
