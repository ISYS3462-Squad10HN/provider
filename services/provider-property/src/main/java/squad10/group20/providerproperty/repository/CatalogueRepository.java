package squad10.group20.providerproperty.repository;

import java.util.List;
import java.util.Map;
import java.time.LocalDate;
import squad10.group20.providerproperty.config.ProviderAccess.Provider;
import squad10.group20.providerproperty.dto.Catalogue.*;

public interface CatalogueRepository {
    <T> T withOwnerLock(String country, String owner, java.util.function.Supplier<T> work);
    java.util.Optional<HistoricalPolicy> historicalPolicy(String country, String roomId, java.time.Instant at);
    java.util.Optional<RoomPolicy> roomPolicy(String country, String roomId, java.time.Instant at);
    ProviderView saveProvider(String country, Provider owner, ProviderInput input);
    void syncProvider(String country, Provider owner);
    List<ArchivedRoom> archivedRooms(String country, String owner);
    List<Branch> branches(String country, String owner);
    Branch saveBranch(String country, String owner, String id, BranchInput input);
    void archiveBranch(String country, String owner, String id);
    List<Room> rooms(String country, String owner, String branchId);
    Room room(String country, String owner, String id);
    List<InventoryDay> inventory(String country, String owner, String roomId, LocalDate from, LocalDate to);
    void saveInventory(String country, String owner, String roomId, List<InventoryDay> days);
    Room saveRoom(String country, String owner, String branchId, String id, RoomInput input);
    void archiveRoom(String country, String owner, String id);
    List<Policy> policies(String country, String owner);
    Policy savePolicy(String country, String owner, String id, PolicyInput input);
    default void savePolicyRooms(String country, String owner, String id, List<String> roomIds) {
        savePolicyRooms(country, owner, id, roomIds, null);
    }

    void savePolicyRooms(String country, String owner, String id, List<String> roomIds, Map<String, String> expectedPolicies);
    Image addImage(String country, String owner, String roomId, ImageUpload upload);
    List<Image> orderImages(String country, String owner, String roomId, List<ImageOrder> images);
    void removeImage(String country, String owner, String roomId, String imageId);
    Media media(String country, String imageId);
}
