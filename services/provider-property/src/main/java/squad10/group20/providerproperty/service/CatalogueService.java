package squad10.group20.providerproperty.service;

import java.util.List;
import java.util.Map;
import java.time.LocalDate;
import squad10.group20.providerproperty.config.ProviderAccess.Provider;
import squad10.group20.providerproperty.dto.Catalogue.*;
import squad10.group20.providerproperty.dto.PropertyMessages.Market;

public interface CatalogueService {
    Room savePortalRoom(String country, String owner, String branchId, String roomId, RoomInput input, List<ImageOrder> photos);
    List<Image> addPortalImages(String country, String owner, String roomId, List<ImageUpload> uploads);
    boolean verifyDiscount(DiscountEvidence evidence);
    HistoricalPolicy historicalPolicy(String country, String roomId, java.time.Instant at);
    RoomPolicy roomPolicy(String country, String roomId, java.time.Instant at);
    ProviderView saveProvider(String country, Provider owner, ProviderInput input);
    String syncProvider(String country, Provider owner);
    List<ArchivedRoom> archivedRooms(String country, String owner);
    List<Market> markets(String country);
    List<Branch> branches(String country, String owner);
    Branch saveBranch(String country, String owner, String id, BranchInput input);
    void archiveBranch(String country, String owner, String id);
    List<Room> rooms(String country, String owner, String branchId);
    Branch branch(String country, String owner, String id);
    Room room(String country, String owner, String id);
    List<InventoryDay> inventory(String country, String owner, String roomId, LocalDate from, LocalDate to);
    void saveInventory(String country, String owner, String roomId, List<InventoryDay> days);
    Policy policy(String country, String owner, String id);
    Room saveRoom(String country, String owner, String branchId, String id, RoomInput input);
    void archiveRoom(String country, String owner, String id);
    List<Policy> policies(String country, String owner);
    Policy savePolicy(String country, String owner, String id, PolicyInput input);
    void savePolicyRooms(String country, String owner, String id, List<String> roomIds, Map<String, String> expectedPolicies);
    Image addImage(String country, String owner, String roomId, ImageUpload upload);
    List<Image> replacePortalPhotos(String country, String owner, String roomId, List<ImageOrder> photos);
    List<Image> orderImages(String country, String owner, String roomId, List<ImageOrder> images);
    void removeImage(String country, String owner, String roomId, String imageId);
    Media media(String country, String imageId);
}
