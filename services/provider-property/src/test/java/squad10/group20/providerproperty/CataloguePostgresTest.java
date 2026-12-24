package squad10.group20.providerproperty;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import squad10.group20.providerproperty.config.ProviderAccess.Provider;
import squad10.group20.providerproperty.dto.BookingStatusChanged;
import squad10.group20.providerproperty.dto.Catalogue.*;
import squad10.group20.providerproperty.repository.JdbcCatalogueRepository;
import squad10.group20.providerproperty.repository.JdbcPropertyRepository;
import squad10.group20.providerproperty.service.CatalogueException;
import static org.junit.jupiter.api.Assertions.*;

@EnabledIfEnvironmentVariable(named="PROPERTY_TEST_JDBC_URL", matches=".+")
class CataloguePostgresTest {
    private static final String schema = "test_" + UUID.randomUUID().toString().replace("-", "");
    private static JdbcTemplate admin;
    private static JdbcTemplate db;
    private static JdbcCatalogueRepository catalogue;
    private static JdbcPropertyRepository property;
    private static final Provider owner = new Provider("owner", "Original", "PROVIDER_RECEPTIONIST", "HOTEL", null);
    private static final Provider other = new Provider("other", "Other", "PROVIDER_RECEPTIONIST", "HOTEL", null);

    @BeforeAll static void setup() {
        String url = System.getenv("PROPERTY_TEST_JDBC_URL");
        String user = System.getenv("PROPERTY_TEST_DB_USER");
        String password = System.getenv("PROPERTY_TEST_DB_PASSWORD");
        admin = new JdbcTemplate(new DriverManagerDataSource(url, user, password));
        admin.execute("CREATE SCHEMA " + schema);
        var source = new DriverManagerDataSource(url + (url.contains("?") ? "&" : "?") + "currentSchema=" + schema, user, password);
        new ResourceDatabasePopulator(new ClassPathResource("directory.sql"), new ClassPathResource("property.sql")).execute(source);
        db = new JdbcTemplate(source);
        catalogue = new JdbcCatalogueRepository(source, source, source, "https://new.example");
        property = new JdbcPropertyRepository(source, source, source, "https://new.example");
        catalogue.syncProvider("JP", owner);
        catalogue.syncProvider("JP", other);
    }

    @AfterAll static void cleanup() {
        if (admin != null) admin.execute("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
    }

    private RoomInput input(String policy, int quantity) {
        return new RoomInput("Double", "DOUBLE_BED", null, false, quantity, 2,
                new BigDecimal("12000"), "JPY", List.of("FREE_WIFI"), policy);
    }

    @Test void firstBranchUsesCategoryFromAccount() {
        var newProvider = new Provider("new-provider", "New Hotel", "PROVIDER_RECEPTIONIST", "HOTEL", null);
        catalogue.syncProvider("JP", newProvider);
        var branch = catalogue.saveBranch("JP", newProvider.id(), null, new BranchInput("Tokyo", "Street", "JP-TYO"));
        assertNotNull(branch.branchId());
        catalogue.syncProvider("KR", newProvider);
    }

    @Test void catalogueLifecycleAndOwnership() {
        var branch = catalogue.saveBranch("JP", owner.id(), null, new BranchInput("Tokyo", "Street", "JP-TYO"));
        var policy = catalogue.savePolicy("JP", owner.id(), null,
                new PolicyInput("Saver", null, BigDecimal.TEN, null, null, true));
        var room = catalogue.saveRoom("JP", owner.id(), branch.branchId(), null, input(policy.policyId(), 3));
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Tokyo"));
        assertEquals(3, property.listings("JP", "JP-TYO", owner.id(), room.roomId(), today, today.plusDays(2)).getFirst().availableQuantity());
        catalogue.saveInventory("JP", owner.id(), room.roomId(), List.of(new InventoryDay(today, 2),
                new InventoryDay(today.minusDays(1), 3)));
        assertEquals(2, property.listings("JP", "JP-TYO", owner.id(), room.roomId(), today, today.plusDays(2)).getFirst().availableQuantity());
        assertThrows(CatalogueException.class, () -> catalogue.saveRoom("JP", other.id(), null, room.roomId(), input(null, 1)));
        var ended = catalogue.savePolicy("JP", owner.id(), policy.policyId(),
                new PolicyInput("Saver", null, BigDecimal.TEN, null, null, false));
        assertNotNull(ended.createdAt());
        assertNotNull(ended.endedAt());
        assertEquals(2, catalogue.saveRoom("JP", owner.id(), null, room.roomId(), input(policy.policyId(), 2)).listedQuantity());
        var image = catalogue.addImage("JP", owner.id(), room.roomId(), new ImageUpload(new byte[]{1, 2}, "image/png", null));
        assertTrue(image.url().startsWith("https://new.example/"));
        catalogue.archiveRoom("JP", owner.id(), room.roomId());
        assertEquals(0, db.queryForObject("SELECT count(*) FROM property_room WHERE room_id=?", Integer.class, room.roomId()));
        assertEquals(room.roomId(), catalogue.archivedRooms("JP", owner.id()).getFirst().roomId());
        assertArrayEquals(new byte[]{1, 2}, catalogue.media("JP", image.imageId()).content());
        assertTrue(property.listings("JP", "JP-TYO", owner.id(), room.roomId(), today, today.plusDays(1)).isEmpty());
        assertThrows(CatalogueException.class, () -> catalogue.room("JP", owner.id(), room.roomId()));
    }

    private Room newRoom(int quantity) {
        var branch = catalogue.saveBranch("JP", owner.id(), null, new BranchInput("Kyoto", "Street", "JP-KYO"));
        return catalogue.saveRoom("JP", owner.id(), branch.branchId(), null, input(null, quantity));
    }

    private List<Integer> available(Room room, LocalDate from, LocalDate to) {
        return catalogue.inventory("JP", owner.id(), room.roomId(), from, to).stream().map(InventoryDay::availableQuantity).toList();
    }

    @Test void comingDaysKeepTheRoomsAlreadyTakenWhenTheQuantityChanges() {
        var room = newRoom(10);
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Tokyo"));
        LocalDate yesterday = today.minusDays(1);
        LocalDate tomorrow = today.plusDays(1);
        // 1 room taken today, 4 tomorrow.
        catalogue.saveInventory("JP", owner.id(), room.roomId(), List.of(new InventoryDay(yesterday, 5),
                new InventoryDay(today, 9), new InventoryDay(tomorrow, 6)));

        catalogue.saveRoom("JP", owner.id(), null, room.roomId(), input(null, 8));
        assertEquals(List.of(5, 7, 4), available(room, yesterday, tomorrow));
        catalogue.saveRoom("JP", owner.id(), null, room.roomId(), input(null, 12));
        assertEquals(List.of(5, 11, 8), available(room, yesterday, tomorrow));

        var refused = assertThrows(CatalogueException.class,
                () -> catalogue.saveRoom("JP", owner.id(), null, room.roomId(), input(null, 3)));
        assertEquals(CatalogueException.Kind.CONFLICT, refused.kind());
        assertEquals(12, catalogue.room("JP", owner.id(), room.roomId()).listedQuantity());
        assertEquals(List.of(5, 11, 8), available(room, yesterday, tomorrow));
        assertEquals(4, catalogue.saveRoom("JP", owner.id(), null, room.roomId(), input(null, 4)).listedQuantity());
        assertEquals(List.of(5, 3, 0), available(room, yesterday, tomorrow));
    }

    private static void booking(String id, Room room, String status, long revision) {
        catalogue.saveBookingStatus("JP", new BookingStatusChanged(id, room.roomId(), "JP", status, revision));
    }

    @Test void pendingBookingsKeepARoomAndItsBranchFromBeingArchived() {
        var room = newRoom(2);
        var free = catalogue.saveRoom("JP", owner.id(), room.branchId(), null, input(null, 1));
        booking("b1", room, "PENDING_APPROVAL", 1);
        booking("b2", room, "CONFIRMED", 1);

        var refused = assertThrows(CatalogueException.class, () -> catalogue.archiveRoom("JP", owner.id(), room.roomId()));
        assertEquals(CatalogueException.Kind.CONFLICT, refused.kind());
        assertThrows(CatalogueException.class, () -> catalogue.archiveBranch("JP", owner.id(), room.branchId()));
        assertEquals(2, catalogue.rooms("JP", owner.id(), room.branchId()).size());
        catalogue.archiveRoom("JP", owner.id(), free.roomId());

        booking("b1", room, "CONFIRMED", 2);
        // The same event again, or an older one arriving late, changes nothing.
        booking("b1", room, "PENDING_APPROVAL", 1);
        catalogue.archiveRoom("JP", owner.id(), room.roomId());
        catalogue.archiveBranch("JP", owner.id(), room.branchId());
    }
}
