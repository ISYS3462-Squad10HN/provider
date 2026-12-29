package squad10.group20.providerproperty.controller;

import java.io.IOException;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import jakarta.validation.Validator;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import squad10.group20.providerproperty.config.ProviderAccess.Provider;
import squad10.group20.providerproperty.dto.Catalogue.*;
import squad10.group20.providerproperty.service.CatalogueException;
import squad10.group20.providerproperty.service.CatalogueService;

/** Provider portal views of the same catalogue used by the country-specific API. */
@RestController
@RequestMapping("/api")
public class PortalCatalogueController {
    private final CatalogueService service;
    private final Validator validator;
    private static final List<String> COUNTRIES = List.of("JP", "KR");

    public PortalCatalogueController(CatalogueService service, Validator validator) {
        this.service = service;
        this.validator = validator;
    }

    record City(String id, String name) {}
    record BranchForm(String name, String countryCode, String cityId, String address) {}
    record BranchView(String id, String name, String countryCode, City city, String address, String currency,
            int roomTypes, long sharedRoomTypes, int roomCount, String coverPhotoUrl) {}
    record OwnedBranch(String country, Branch branch) {}
    record Photo(String id, String url, String description, String name) {}
    record RoomView(String id, String branchId, String branchName, String name, String type, String description,
            int count, int maxGuests, BigDecimal nightlyPrice, String currency, List<String> amenities,
            String discountPackageId, String discountPackageName, boolean onPartnerSites,
            List<Photo> photos, String coverPhotoUrl) {}
    record Page(List<RoomView> items, String nextCursor) {}
    record PhotoOrder(List<PhotoEdit> photos) {}
    record PhotoEdit(String id, String description) {}
    record RoomForm(String name, String description, String type, Integer count, Integer maxGuests,
            BigDecimal nightlyPrice, List<String> amenities, String discountPackageId, Boolean onPartnerSites,
            List<PhotoEdit> photos) {}

    record Archived(String id, String name, String branchId, String branchName, int count,
            String coverPhotoUrl, java.time.Instant archivedAt) {}
    record ArchivePage(List<Archived> items, String nextCursor) {}

    @GetMapping("/rooms/archived")
    public ArchivePage archived(@RequestAttribute("catalogueProvider") Provider owner,
            @RequestParam(required=false) String cursor) {
        var rows = COUNTRIES.stream().flatMap(country -> service.archivedRooms(country, owner.id()).stream())
                .sorted(java.util.Comparator.comparing(ArchivedRoom::archivedAt).reversed().thenComparing(ArchivedRoom::roomId))
                .toList();
        int start = 0;
        if (cursor != null) {
            while (start < rows.size() && !cursor.equals(rows.get(start).roomId())) start++;
            if (start == rows.size()) throw new CatalogueException(CatalogueException.Kind.INVALID, "Invalid archive cursor.");
            start++;
        }
        int end = Math.min(start + 20, rows.size());
        var items = rows.subList(start, end).stream().map(r -> new Archived(r.roomId(), r.name(), r.branchId(),
                r.branchName(), r.listedQuantity(), r.coverPhoto(), r.archivedAt())).toList();
        return new ArchivePage(items, end < rows.size() ? rows.get(end - 1).roomId() : null);
    }

    private OwnedBranch locate(String owner, String id) {
        for (String country : COUNTRIES)
            for (Branch b : service.branches(country, owner))
                if (b.branchId().equals(id)) return new OwnedBranch(country, b);
        throw new CatalogueException(CatalogueException.Kind.MISSING, "Branch not found.");
    }

    private BranchView view(String owner, String country, Branch b) {
        var rooms = service.rooms(country, owner, b.branchId());
        String city = service.markets(country).stream().filter(m -> b.cityCode().equals(m.cityCode()))
                .findFirst().orElseThrow().name();
        String cover = rooms.stream().flatMap(r -> r.images().stream()).map(Image::url).findFirst().orElse(null);
        return new BranchView(b.branchId(), b.name(), country, new City(b.cityCode(), city), b.address(),
                b.currency(), rooms.size(), rooms.stream().filter(Room::sharedOnPartnerSites).count(),
                rooms.stream().mapToInt(Room::listedQuantity).sum(), cover);
    }

    @GetMapping("/branches")
    public List<BranchView> branches(@RequestAttribute("catalogueProvider") Provider owner) {
        var result = new ArrayList<BranchView>();
        for (String country : COUNTRIES)
            for (Branch b : service.branches(country, owner.id())) result.add(view(owner.id(), country, b));
        return result;
    }

    @GetMapping("/branches/{id}")
    public BranchView branch(@PathVariable String id, @RequestAttribute("catalogueProvider") Provider owner) {
        var found = locate(owner.id(), id);
        return view(owner.id(), found.country(), found.branch());
    }



    private void validate(Object input) {
        var errors = validator.validate(input);
        if (!errors.isEmpty()) throw new CatalogueException(CatalogueException.Kind.INVALID,
                errors.iterator().next().getPropertyPath() + " is invalid.");
    }

    @PostMapping("/branches")
    @ResponseStatus(HttpStatus.CREATED)
    public BranchView create(@RequestAttribute("catalogueProvider") Provider owner, @RequestBody BranchForm form) {
        return save(owner, null, form);
    }

    @PutMapping("/branches/{id}")
    public BranchView update(@RequestAttribute("catalogueProvider") Provider owner, @PathVariable String id,
            @RequestBody BranchForm form) {
        if (!locate(owner.id(), id).country().equals(form.countryCode()))
            throw new CatalogueException(CatalogueException.Kind.INVALID, "A branch cannot move between country shards.");
        return save(owner, id, form);
    }

    private BranchView save(Provider owner, String id, BranchForm form) {
        var input = new BranchInput(form.name(), form.address(), form.cityId());
        validate(input);
        if (form.countryCode() == null || !COUNTRIES.contains(form.countryCode()))
            throw new CatalogueException(CatalogueException.Kind.INVALID, "Unsupported country.");
        var saved = service.saveBranch(form.countryCode(), service.syncProvider(form.countryCode(), owner), id, input);
        return view(owner.id(), form.countryCode(), saved);
    }

    private RoomView roomView(OwnedBranch b, Room r, String policyName) {
        var photos = r.images().stream().map(i -> new Photo(i.imageId(), i.url(), i.caption(), i.imageId())).toList();
        return new RoomView(r.roomId(), r.branchId(), b.branch().name(), r.name(), r.roomType(),
                r.description() == null ? "" : r.description(), r.listedQuantity(), r.maxGuests(), r.nightlyPrice(),
                r.currency(), r.amenities(), r.policyId(), policyName, r.sharedOnPartnerSites(), photos,
                photos.isEmpty() ? null : photos.getFirst().url());
    }

    @GetMapping("/branches/{id}/rooms")
    public Page rooms(@RequestAttribute("catalogueProvider") Provider owner, @PathVariable String id,
            @RequestParam(required=false) String cursor) {
        var b = locate(owner.id(), id);
        var rows = service.rooms(b.country(), owner.id(), id);
        int start = 0;
        if (cursor != null) {
            while (start < rows.size() && !cursor.equals(rows.get(start).roomId())) start++;
            if (start == rows.size()) throw new CatalogueException(CatalogueException.Kind.INVALID, "Invalid room cursor.");
            start++;
        }
        int end = Math.min(start + 20, rows.size());
        var policies = service.policies(b.country(), owner.id());
        var items = rows.subList(start,end).stream().map(r -> roomView(b, r, policies.stream()
                .filter(p -> p.policyId().equals(r.policyId())).map(Policy::packageName).findFirst().orElse(null))).toList();
        return new Page(items, end < rows.size() ? rows.get(end-1).roomId() : null);
    }

    private Room ownedRoom(OwnedBranch b, Provider owner, String roomId) {
        var room = service.room(b.country(), owner.id(), roomId);
        if (!room.branchId().equals(b.branch().branchId()))
            throw new CatalogueException(CatalogueException.Kind.MISSING, "Room not found in branch.");
        return room;
    }

    @GetMapping("/branches/{id}/rooms/{roomId}")
    public RoomView room(@RequestAttribute("catalogueProvider") Provider owner, @PathVariable String id,
            @PathVariable String roomId) {
        var b = locate(owner.id(), id);
        return roomView(b, ownedRoom(b, owner, roomId), null);
    }

    private RoomInput input(OwnedBranch b, RoomForm f) {
        var input = new RoomInput(f.name(), f.type(), f.description(), f.onPartnerSites(), f.count(), f.maxGuests(),
                f.nightlyPrice(), b.branch().currency(), f.amenities(), f.discountPackageId());
        validate(input);
        return input;
    }

    @PostMapping("/branches/{id}/rooms")
    @ResponseStatus(HttpStatus.CREATED)
    public RoomView addRoom(@RequestAttribute("catalogueProvider") Provider owner, @PathVariable String id,
            @RequestBody RoomForm form) {
        var b = locate(owner.id(), id);
        return roomView(b, service.saveRoom(b.country(), owner.id(), id, null, input(b, form)), null);
    }

    @PutMapping("/branches/{id}/rooms/{roomId}")
    public RoomView editRoom(@RequestAttribute("catalogueProvider") Provider owner, @PathVariable String id,
            @PathVariable String roomId, @RequestBody RoomForm form) {
        var b = locate(owner.id(), id);
        ownedRoom(b, owner, roomId);
        if (form.photos() != null && form.photos().stream().anyMatch(java.util.Objects::isNull))
            throw new CatalogueException(CatalogueException.Kind.INVALID, "Invalid photo.");
        var fields = input(b, form);
        var order = form.photos() == null ? null : form.photos().stream()
                .map(p -> new ImageOrder(p.id(), p.description())).toList();
        if (order != null) order.forEach(this::validate);
        return roomView(b, service.savePortalRoom(b.country(), owner.id(), id, roomId, fields, order), null);
    }

    @PostMapping("/branches/{id}/rooms/{roomId}/archive")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void archiveRoom(@RequestAttribute("catalogueProvider") Provider owner, @PathVariable String id,
            @PathVariable String roomId) {
        var branch = locate(owner.id(), id);
        ownedRoom(branch, owner, roomId);
        service.archiveRoom(branch.country(), owner.id(), roomId);
    }

    @PutMapping("/branches/{id}/rooms/{roomId}/photos")
    public List<Photo> orderPhotos(@RequestAttribute("catalogueProvider") Provider owner, @PathVariable String id,
            @PathVariable String roomId, @RequestBody PhotoOrder form) {
        var branch = locate(owner.id(), id);
        ownedRoom(branch, owner, roomId);
        if (form.photos() == null || form.photos().stream().anyMatch(java.util.Objects::isNull))
            throw new CatalogueException(CatalogueException.Kind.INVALID, "Invalid photo order.");
        var order = form.photos().stream().map(photo -> new ImageOrder(photo.id(), photo.description())).toList();
        order.forEach(this::validate);
        return service.replacePortalPhotos(branch.country(), owner.id(), roomId, order).stream()
                .map(image -> new Photo(image.imageId(), image.url(), image.caption(), image.imageId())).toList();
    }

    @PostMapping("/branches/{id}/rooms/{roomId}/photos")
    public List<Photo> upload(@RequestAttribute("catalogueProvider") Provider owner, @PathVariable String id,
            @PathVariable String roomId, @RequestParam("photos") List<MultipartFile> files) throws IOException {
        var b = locate(owner.id(), id);
        ownedRoom(b, owner, roomId);
        var uploads = new ArrayList<ImageUpload>();
        for (var file : files) uploads.add(new ImageUpload(file.getBytes(), file.getContentType(), ""));
        return service.addPortalImages(b.country(), owner.id(), roomId, uploads).stream()
                .map(i -> new Photo(i.imageId(), i.url(), "", i.imageId())).toList();
    }
}
