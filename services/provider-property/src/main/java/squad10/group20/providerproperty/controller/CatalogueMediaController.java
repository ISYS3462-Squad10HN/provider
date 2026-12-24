package squad10.group20.providerproperty.controller;

import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import squad10.group20.providerproperty.service.CatalogueService;

@RestController
public class CatalogueMediaController {
    private final CatalogueService service;

    public CatalogueMediaController(CatalogueService service) { this.service = service; }

    @GetMapping("/api/catalogue-media/{country}/{imageId}")
    public ResponseEntity<byte[]> media(@PathVariable String country, @PathVariable String imageId) {
        var media = service.media(country, imageId);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(media.contentType()))
                .header("X-Content-Type-Options", "nosniff").header("Cache-Control", "no-store").body(media.content());
    }
}
