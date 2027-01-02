package squad10.group20.providerproperty.service;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import javax.imageio.ImageIO;
import org.springframework.stereotype.Service;
import squad10.group20.providerproperty.config.ProviderAccess.Provider;
import squad10.group20.providerproperty.dto.Catalogue.*;
import squad10.group20.providerproperty.dto.PropertyMessages.Market;
import squad10.group20.providerproperty.repository.CatalogueRepository;
import squad10.group20.providerproperty.repository.PropertyRepository;

@Service
public class CatalogueServiceImpl implements CatalogueService {
    private final CatalogueRepository catalogue;
    private final PropertyRepository property;

    private final BookingRoomGuard booking;

    public CatalogueServiceImpl(CatalogueRepository catalogue, PropertyRepository property, BookingRoomGuard booking) {
        this.booking = booking;
        this.catalogue = catalogue;
        this.property = property;
    }

    private void country(String country) {
        if (country == null || !Set.of("JP", "KR").contains(country)) throw invalid("Unsupported country.");
    }

    private CatalogueException invalid(String message) { return new CatalogueException(CatalogueException.Kind.INVALID, message); }
    private CatalogueException missing() { return new CatalogueException(CatalogueException.Kind.MISSING, "Catalogue item not found."); }

    public boolean verifyDiscount(DiscountEvidence evidence) {
        if (evidence == null || evidence.sentAt() == null || evidence.sentAt().isAfter(java.time.Instant.now()))
            throw invalid("Invalid discount evidence.");
        HistoricalPolicy policy = historicalPolicy(evidence.country(), evidence.roomId(), evidence.sentAt());
        return PolicyVerification.matches(policy, evidence);
    }

    public HistoricalPolicy historicalPolicy(String country, String roomId, java.time.Instant at) {
        country(country);
        if (roomId == null || roomId.isBlank() || roomId.length() > 64 || at == null || at.isAfter(java.time.Instant.now()))
            throw invalid("Invalid historical policy lookup.");
        HistoricalPolicy p = catalogue.historicalPolicy(country, roomId, at).orElseThrow(this::missing);
        String zone = property.market(country, p.cityCode()).orElseThrow(this::missing).timeZone();
        return new HistoricalPolicy(p.policyId(), p.revision(), p.providerId(), p.cityCode(), p.percentage(),
                p.startsOn(), p.endsOn(), p.active(), zone);
    }

    public RoomPolicy roomPolicy(String country, String roomId, java.time.Instant at) {
        country(country);
        if (roomId == null || roomId.isBlank() || roomId.length() > 64 || at == null || at.isAfter(java.time.Instant.now()))
            throw invalid("Invalid room policy lookup.");
        RoomPolicy p = catalogue.roomPolicy(country, roomId, at).orElseThrow(this::missing);
        String zone = property.market(country, p.cityCode()).orElseThrow(this::missing).timeZone();
        java.time.ZoneId.of(zone);
        return new RoomPolicy(p.roomId(), p.providerId(), p.cityCode(), p.policyId(), p.revision(),
                p.packageName(), p.percentage(), p.startsOn(), p.endsOn(), p.active(), zone, p.nightlyPrice(), p.currency());
    }

    public ProviderView saveProvider(String country, Provider owner, ProviderInput input) {
        country(country);
        if (owner.companyName() == null || owner.companyName().isBlank()) throw invalid("Complete the provider profile first.");
        return catalogue.saveProvider(country, owner, input);
    }

    public String syncProvider(String country, Provider owner) {
        country(country);
        if (owner.companyName() == null || owner.companyName().isBlank()) throw invalid("Complete the provider profile first.");
        catalogue.syncProvider(country, owner);
        return owner.id();
    }

    public List<ArchivedRoom> archivedRooms(String country, String owner) {
        country(country);
        return catalogue.archivedRooms(country, owner);
    }

    public List<Market> markets(String country) {
        country(country);
        return property.markets(country);
    }

    public List<Branch> branches(String country, String owner) {
        country(country);
        return catalogue.branches(country, owner);
    }

    public Branch saveBranch(String country, String owner, String id, BranchInput input) {
        country(country);
        if (property.market(country, input.cityCode()).isEmpty()) throw invalid("City does not belong to this country.");
        return catalogue.saveBranch(country, owner, id, input);
    }

    public void archiveBranch(String country, String owner, String id) {
        country(country);
        catalogue.withOwnerLock(country, owner, () -> {
            var rooms = catalogue.rooms(country, owner, id).stream().map(Room::roomId).toList();
            archiveWithBookingGuard(owner, rooms, () -> catalogue.archiveBranch(country, owner, id));
            return null;
        });
    }

    public List<Room> rooms(String country, String owner, String branchId) {
        country(country);
        return catalogue.rooms(country, owner, branchId);
    }

    public Branch branch(String country, String owner, String id) {
        return branches(country, owner).stream().filter(b -> b.branchId().equals(id)).findFirst().orElseThrow(this::missing);
    }

    public Room room(String country, String owner, String id) {
        country(country);
        return catalogue.room(country, owner, id);
    }

    public List<InventoryDay> inventory(String country, String owner, String roomId, LocalDate from, LocalDate to) {
        country(country);
        if (from == null || to == null || to.isBefore(from) || ChronoUnit.DAYS.between(from, to) > 365)
            throw invalid("Choose an inventory range of up to 366 days.");
        return catalogue.inventory(country, owner, roomId, from, to);
    }

    public void saveInventory(String country, String owner, String roomId, List<InventoryDay> days) {
        country(country);
        if (days == null || days.isEmpty() || days.size() > 366 || days.stream().anyMatch(d ->
                d == null || d.date() == null || d.availableQuantity() == null || d.availableQuantity() < 0)
                || days.stream().map(InventoryDay::date).distinct().count() != days.size())
            throw invalid("Provide up to 366 unique dates with nonnegative availability.");
        catalogue.saveInventory(country, owner, roomId, days);
    }

    public Policy policy(String country, String owner, String id) {
        return policies(country, owner).stream().filter(p -> p.policyId().equals(id)).findFirst().orElseThrow(this::missing);
    }

    public Room saveRoom(String country, String owner, String branchId, String id, RoomInput input) {
        country(country);
        if (!(country.equals("JP") ? "JPY" : "KRW").equals(input.currency()))
            throw invalid("Price currency must match the branch country.");
        if (input.nightlyPrice().stripTrailingZeros().scale() > 0) throw invalid("Use whole local currency units.");
        if (input.amenities().stream().distinct().count() != input.amenities().size()) throw invalid("Duplicate amenities.");
        return catalogue.saveRoom(country, owner, branchId, id, input);
    }

    public void archiveRoom(String country, String owner, String id) {
        country(country);
        catalogue.withOwnerLock(country, owner, () -> {
            catalogue.room(country, owner, id);
            archiveWithBookingGuard(owner, List.of(id), () -> catalogue.archiveRoom(country, owner, id));
            return null;
        });
    }

    private void archiveWithBookingGuard(String owner, List<String> rooms, Runnable archive) {
        booking.close(owner, rooms);
        try {
            archive.run();
        } catch (RuntimeException failure) {
            try {
                booking.reopen(owner, rooms);
            } catch (RuntimeException recoveryFailure) {
                failure.addSuppressed(recoveryFailure);
            }
            throw failure;
        }
    }

    public List<Policy> policies(String country, String owner) {
        country(country);
        return catalogue.policies(country, owner);
    }

    public Policy savePolicy(String country, String owner, String id, PolicyInput input) {
        country(country);
        if (input.startsOn() != null && input.endsOn() != null && input.endsOn().isBefore(input.startsOn()))
            throw invalid("Policy end precedes its start.");
        if (id == null && input.endsOn() != null && input.endsOn().isBefore(LocalDate.now(ZoneId.of(country.equals("JP") ? "Asia/Tokyo" : "Asia/Seoul"))))
            throw new CatalogueException(CatalogueException.Kind.INVALID, "The last day is already over.", "endsOn");
        return catalogue.savePolicy(country, owner, id, input);
    }

    public void savePolicyRooms(String country, String owner, String id, List<String> roomIds, Map<String, String> expectedPolicies) {
        country(country);
        if (roomIds == null || roomIds.stream().anyMatch(roomId -> roomId == null || roomId.isBlank() || roomId.length() > 64)
                || roomIds.stream().distinct().count() != roomIds.size()) throw invalid("Invalid room selection.");
        if (expectedPolicies != null && (!expectedPolicies.keySet().equals(Set.copyOf(roomIds))
                || expectedPolicies.values().stream().anyMatch(policy -> policy != null && (policy.isBlank() || policy.length() > 64)))) {
            throw invalid("Invalid room assignment check.");
        }
        catalogue.savePolicyRooms(country, owner, id, roomIds, expectedPolicies);
    }

    public Image addImage(String country, String owner, String roomId, ImageUpload upload) {
        country(country);
        byte[] bytes = upload.content();
        boolean png = bytes.length >= 8 && (bytes[0] & 255) == 137 && bytes[1] == 80 && bytes[2] == 78
                && bytes[3] == 71 && bytes[4] == 13 && bytes[5] == 10 && bytes[6] == 26 && bytes[7] == 10;
        boolean jpeg = bytes.length >= 3 && (bytes[0] & 255) == 255 && (bytes[1] & 255) == 216 && (bytes[2] & 255) == 255;
        boolean webp = bytes.length >= 12 && bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P';
        if (bytes.length > 5 * 1024 * 1024 || !(png && "image/png".equals(upload.contentType()) && opens(bytes)
                || jpeg && "image/jpeg".equals(upload.contentType()) && opens(bytes)
                || webp && "image/webp".equals(upload.contentType()) && completeWebp(bytes)))
            throw invalid("Use a PNG, JPEG or WebP image up to 5 MiB.");
        return catalogue.addImage(country, owner, roomId, upload);
    }

    /** The header can be read and gives a size. The pixels aren't decoded: a 5 MiB photo can take 200 MB of memory. */
    private static boolean opens(byte[] bytes) {
        try (var input = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) return false;
            var reader = readers.next();
            try {
                reader.setInput(input);
                return reader.getWidth(0) > 0 && reader.getHeight(0) > 0;
            } finally {
                reader.dispose();
            }
        } catch (IOException | RuntimeException damaged) {
            return false;
        }
    }

    /** Java can't open WebP, so: a known first part, and as many bytes as the file says it has. */
    private static boolean completeWebp(byte[] bytes) {
        if (bytes.length < 30) return false;
        String part = new String(bytes, 12, 4, StandardCharsets.US_ASCII);
        long size = Integer.toUnsignedLong(ByteBuffer.wrap(bytes, 4, 4).order(ByteOrder.LITTLE_ENDIAN).getInt());
        return Set.of("VP8 ", "VP8L", "VP8X").contains(part) && size + 8 <= bytes.length;
    }

    public List<Image> orderImages(String country, String owner, String roomId, List<ImageOrder> images) {
        country(country);
        if (images == null || images.stream().anyMatch(i -> i == null || i.imageId() == null || i.imageId().isBlank()
                || i.caption() != null && i.caption().length() > 500)) throw invalid("Invalid image order.");
        return catalogue.orderImages(country, owner, roomId, images);
    }

    public void removeImage(String country, String owner, String roomId, String imageId) {
        country(country);
        catalogue.removeImage(country, owner, roomId, imageId);
    }

    public Room savePortalRoom(String country, String owner, String branchId, String roomId, RoomInput input,
            List<ImageOrder> photos) {
        return catalogue.withOwnerLock(country, owner, () -> {
            var saved = saveRoom(country, owner, branchId, roomId, input);
            if (photos == null) return saved;
            replacePhotos(country, owner, roomId, saved.images(), photos);
            return room(country, owner, roomId);
        });
    }

    public List<Image> replacePortalPhotos(String country, String owner, String roomId, List<ImageOrder> photos) {
        return catalogue.withOwnerLock(country, owner,
                () -> replacePhotos(country, owner, roomId, room(country, owner, roomId).images(), photos));
    }

    private List<Image> replacePhotos(String country, String owner, String roomId, List<Image> existing, List<ImageOrder> photos) {
        var keep = photos.stream().map(ImageOrder::imageId).collect(java.util.stream.Collectors.toSet());
        for (var image : existing)
            if (!keep.contains(image.imageId())) removeImage(country, owner, roomId, image.imageId());
        return orderImages(country, owner, roomId, photos);
    }

    public List<Image> addPortalImages(String country, String owner, String roomId, List<ImageUpload> uploads) {
        return catalogue.withOwnerLock(country, owner, () -> uploads.stream()
                .map(image -> addImage(country, owner, roomId, image)).toList());
    }

    public Media media(String country, String imageId) {
        country(country);
        return catalogue.media(country, imageId);
    }
}
