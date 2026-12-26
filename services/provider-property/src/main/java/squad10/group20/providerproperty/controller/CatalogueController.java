package squad10.group20.providerproperty.controller;

import jakarta.validation.Valid;
import java.io.IOException;
import java.util.List;
import java.util.UUID;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import squad10.group20.providerproperty.config.ProviderAccess.Provider;
import squad10.group20.providerproperty.dto.Catalogue.*;
import squad10.group20.providerproperty.dto.PropertyMessages.Market;
import squad10.group20.providerproperty.service.CatalogueService;

@RestController
@RequestMapping("/api/catalogue")
public class CatalogueController {
    private final CatalogueService service;

    public CatalogueController(CatalogueService service) { this.service = service; }

    @PutMapping("/{country}/provider")
    public ProviderView provider(@PathVariable String country, @RequestAttribute("catalogueProvider") Provider owner,
            @Valid @RequestBody ProviderInput input) {
        return service.saveProvider(country, owner, input);
    }

    @GetMapping("/{country}/markets")
    public List<Market> markets(@PathVariable String country, @RequestAttribute("catalogueProvider") Provider owner) {
        return service.markets(country);
    }

    @GetMapping("/{country}/branches")
    public List<Branch> branches(@PathVariable String country, @RequestAttribute("catalogueProvider") Provider owner) {
        return service.branches(country, owner.id());
    }

    @GetMapping("/{country}/branches/{id}")
    public Branch branch(@PathVariable String country, @PathVariable String id,
            @RequestAttribute("catalogueProvider") Provider owner) {
        return service.branch(country, owner.id(), id);
    }

    @PostMapping("/{country}/branches") @ResponseStatus(HttpStatus.CREATED)
    public Branch createBranch(@PathVariable String country, @RequestAttribute("catalogueProvider") Provider owner,
            @Valid @RequestBody BranchInput input) {
        return service.saveBranch(country, service.syncProvider(country, owner), null, input);
    }

    @PutMapping("/{country}/branches/{id}")
    public Branch updateBranch(@PathVariable String country, @PathVariable String id,
            @RequestAttribute("catalogueProvider") Provider owner, @Valid @RequestBody BranchInput input) {
        return service.saveBranch(country, service.syncProvider(country, owner), id, input);
    }

    @DeleteMapping("/{country}/branches/{id}") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void archiveBranch(@PathVariable String country, @PathVariable String id,
            @RequestAttribute("catalogueProvider") Provider owner) {
        service.archiveBranch(country, service.syncProvider(country, owner), id);
    }

    @GetMapping("/{country}/rooms/archived")
    public List<ArchivedRoom> archivedRooms(@PathVariable String country, @RequestAttribute("catalogueProvider") Provider owner) {
        return service.archivedRooms(country, owner.id());
    }

    @GetMapping("/{country}/branches/{id}/rooms")
    public List<Room> rooms(@PathVariable String country, @PathVariable String id,
            @RequestAttribute("catalogueProvider") Provider owner) {
        return service.rooms(country, owner.id(), id);
    }

    @GetMapping("/{country}/rooms/{id}")
    public Room room(@PathVariable String country, @PathVariable String id,
            @RequestAttribute("catalogueProvider") Provider owner) {
        return service.room(country, owner.id(), id);
    }

    @GetMapping("/{country}/rooms/{id}/inventory")
    public List<InventoryDay> inventory(@PathVariable String country, @PathVariable String id,
            @RequestAttribute("catalogueProvider") Provider owner,
            @RequestParam @DateTimeFormat(iso=DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso=DateTimeFormat.ISO.DATE) LocalDate to) {
        return service.inventory(country, owner.id(), id, from, to);
    }

    @PutMapping("/{country}/rooms/{id}/inventory") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void saveInventory(@PathVariable String country, @PathVariable String id,
            @RequestAttribute("catalogueProvider") Provider owner, @RequestBody List<InventoryDay> days) {
        service.saveInventory(country, service.syncProvider(country, owner), id, days);
    }

    @PostMapping("/{country}/branches/{id}/rooms") @ResponseStatus(HttpStatus.CREATED)
    public Room createRoom(@PathVariable String country, @PathVariable String id,
            @RequestAttribute("catalogueProvider") Provider owner, @Valid @RequestBody RoomInput input) {
        return service.saveRoom(country, service.syncProvider(country, owner), id, null, input);
    }

    @PutMapping("/{country}/rooms/{id}")
    public Room updateRoom(@PathVariable String country, @PathVariable String id,
            @RequestAttribute("catalogueProvider") Provider owner, @Valid @RequestBody RoomInput input) {
        return service.saveRoom(country, service.syncProvider(country, owner), null, id, input);
    }

    @DeleteMapping("/{country}/rooms/{id}") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void archiveRoom(@PathVariable String country, @PathVariable String id,
            @RequestAttribute("catalogueProvider") Provider owner) {
        service.archiveRoom(country, service.syncProvider(country, owner), id);
    }

    @GetMapping("/{country}/policies")
    public List<Policy> policies(@PathVariable String country, @RequestAttribute("catalogueProvider") Provider owner) {
        return service.policies(country, owner.id());
    }

    @GetMapping("/{country}/policies/{id}")
    public Policy policy(@PathVariable String country, @PathVariable String id,
            @RequestAttribute("catalogueProvider") Provider owner) {
        return service.policy(country, owner.id(), id);
    }

    @PostMapping("/{country}/policies") @ResponseStatus(HttpStatus.CREATED)
    public Policy createPolicy(@PathVariable String country, @RequestAttribute("catalogueProvider") Provider owner,
            @Valid @RequestBody PolicyInput input) {
        return service.savePolicy(country, service.syncProvider(country, owner), null, input);
    }

    @PutMapping("/{country}/policies/{id}")
    public Policy updatePolicy(@PathVariable String country, @PathVariable String id,
            @RequestAttribute("catalogueProvider") Provider owner, @Valid @RequestBody PolicyInput input) {
        return service.savePolicy(country, service.syncProvider(country, owner), id, input);
    }

    @PutMapping("/{country}/policies/{id}/rooms") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void savePolicyRooms(@PathVariable String country, @PathVariable String id,
            @RequestAttribute("catalogueProvider") Provider owner, @Valid @RequestBody PolicyRooms input) {
        service.savePolicyRooms(country, service.syncProvider(country, owner), id, input.roomIds());
    }

    @PostMapping(value="/{country}/rooms/{id}/images", consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public Image upload(@PathVariable String country, @PathVariable String id,
            @RequestAttribute("catalogueProvider") Provider owner, @RequestParam("file") MultipartFile file,
            @RequestParam(value="caption", required=false) String caption,
            @RequestParam(value="uploadId", required=false) UUID uploadId,
            @RequestParam(value="replacesImageId", required=false) String replacesImageId) throws IOException {
        if (caption != null && caption.length() > 500) throw new org.springframework.web.server.ResponseStatusException(
                HttpStatus.BAD_REQUEST, "Caption is too long.");
        if (caption != null && caption.indexOf('\0') >= 0) throw new org.springframework.web.server.ResponseStatusException(
                HttpStatus.BAD_REQUEST, "Caption contains a character that can't be saved.");
        return service.addImage(country, service.syncProvider(country, owner), id, new ImageUpload(file.getBytes(), file.getContentType(), caption, uploadId, replacesImageId));
    }

    @PutMapping("/{country}/rooms/{id}/images")
    public List<Image> orderImages(@PathVariable String country, @PathVariable String id,
            @RequestAttribute("catalogueProvider") Provider owner, @Valid @RequestBody List<@Valid ImageOrder> images) {
        return service.orderImages(country, service.syncProvider(country, owner), id, images);
    }

    @DeleteMapping("/{country}/rooms/{id}/images/{imageId}") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeImage(@PathVariable String country, @PathVariable String id, @PathVariable String imageId,
            @RequestAttribute("catalogueProvider") Provider owner) {
        service.removeImage(country, service.syncProvider(country, owner), id, imageId);
    }

}
