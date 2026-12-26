package squad10.group20.providerproperty;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.Supplier;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import squad10.group20.providerproperty.config.ProviderAccess.Provider;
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

    private static PolicyInput discount(String name, int percentage, LocalDate endsOn, boolean active) {
        return new PolicyInput(name, null, BigDecimal.valueOf(percentage), null, endsOn, active);
    }

    private static CatalogueException refused(String id, PolicyInput input) {
        var refusal = assertThrows(CatalogueException.class, () -> catalogue.savePolicy("JP", owner.id(), id, input));
        assertEquals(CatalogueException.Kind.CONFLICT, refusal.kind());
        return refusal;
    }

    @Test void endedPackagesStayEnded() {
        var ended = catalogue.savePolicy("JP", owner.id(), null, discount("Spring", 10, null, true));
        ended = catalogue.savePolicy("JP", owner.id(), ended.policyId(), discount("Spring", 10, null, false));
        var past = catalogue.savePolicy("JP", owner.id(), null,
                discount("Past", 10, LocalDate.now(ZoneId.of("Asia/Tokyo")).minusDays(1), true));
        String id = ended.policyId();
        assertNull(refused(id, discount("Spring", 20, null, true)).field());
        refused(id, discount("Spring", 10, null, false));
        refused(past.policyId(), discount("Past", 10, null, true));
        assertEquals(ended, catalogue.policies("JP", owner.id()).stream().filter(p -> p.policyId().equals(id)).findFirst().orElseThrow());
        var missing = assertThrows(CatalogueException.class,
                () -> catalogue.savePolicy("JP", other.id(), id, discount("Spring", 10, null, true)));
        assertEquals(CatalogueException.Kind.MISSING, missing.kind());
    }

    @Test void runningPackagesOfAProviderHaveDifferentNames() {
        var summer = catalogue.savePolicy("JP", owner.id(), null, discount("Summer", 10, null, true));
        var autumn = catalogue.savePolicy("JP", owner.id(), null, discount("Autumn", 10, null, true));
        assertEquals("packageName", refused(null, discount(" summer ", 5, null, true)).field());
        refused(autumn.policyId(), discount("SUMMER", 10, null, true));
        catalogue.savePolicy("JP", other.id(), null, discount("Summer", 10, null, true));
        // Its own name, and the name of a package that has ended, are fine.
        catalogue.savePolicy("JP", owner.id(), summer.policyId(), discount("Summer", 15, null, true));
        catalogue.savePolicy("JP", owner.id(), summer.policyId(), discount("Summer", 15, null, false));
        catalogue.savePolicy("JP", owner.id(), autumn.policyId(), discount("Summer", 10, null, true));
    }

    @Test void packagesThatAlreadyShareANameCanStillBeChangedAndEnded() {
        for (String id : List.of("twin-1", "twin-2")) db.update(
                "INSERT INTO discount_policy(policy_id,provider_id,package_name,percentage) VALUES (?,?,'Twin',10)", id, owner.id());
        catalogue.savePolicy("JP", owner.id(), "twin-1", discount("Twin", 20, null, true));
        assertFalse(catalogue.savePolicy("JP", owner.id(), "twin-2", discount("Twin", 10, null, false)).active());
    }

    @Test void aPackageGetsExactlyTheChosenRooms() {
        var branch = catalogue.saveBranch("JP", owner.id(), null, new BranchInput("Kobe", "Street", "JP-TYO"));
        var first = catalogue.savePolicy("JP", owner.id(), null, discount("Rooms A", 10, null, true)).policyId();
        var second = catalogue.savePolicy("JP", owner.id(), null, discount("Rooms B", 20, null, true)).policyId();
        var a = catalogue.saveRoom("JP", owner.id(), branch.branchId(), null, input(first, 1));
        var b = catalogue.saveRoom("JP", owner.id(), branch.branchId(), null, input(second, 1));
        var c = catalogue.saveRoom("JP", owner.id(), branch.branchId(), null, input(null, 1));
        Supplier<List<String>> packages = () -> Stream.of(a, b, c)
                .map(room -> catalogue.room("JP", owner.id(), room.roomId()).policyId()).toList();

        catalogue.savePolicyRooms("JP", owner.id(), first, List.of(b.roomId(), c.roomId(), c.roomId()));
        assertEquals(Arrays.asList(null, first, first), packages.get());

        // One wrong room: nothing changes, not even the rooms before it.
        assertEquals(CatalogueException.Kind.MISSING, assertThrows(CatalogueException.class, () -> catalogue.savePolicyRooms(
                "JP", owner.id(), second, List.of(a.roomId(), "unknown"))).kind());
        assertEquals(CatalogueException.Kind.MISSING, assertThrows(CatalogueException.class, () -> catalogue.savePolicyRooms(
                "JP", other.id(), first, List.of())).kind());
        var theirs = catalogue.savePolicy("JP", other.id(), null, discount("Theirs", 10, null, true)).policyId();
        assertThrows(CatalogueException.class, () -> catalogue.savePolicyRooms("JP", other.id(), theirs, List.of(a.roomId())));
        assertEquals(Arrays.asList(null, first, first), packages.get());

        catalogue.savePolicyRooms("JP", owner.id(), first, List.of());
        assertEquals(Arrays.asList(null, null, null), packages.get());
        catalogue.savePolicy("JP", owner.id(), first, discount("Rooms A", 10, null, false));
        assertEquals(CatalogueException.Kind.CONFLICT, assertThrows(CatalogueException.class, () -> catalogue.savePolicyRooms(
                "JP", owner.id(), first, List.of(a.roomId()))).kind());
    }

    @Test void twoSavesAtTheSameTimeCannotTakeOneName() throws Exception {
        try (var pool = Executors.newSingleThreadExecutor(); var first = db.getDataSource().getConnection()) {
            // Another save is under way: it holds the provider and has added "Rush", but isn't finished.
            first.setAutoCommit(false);
            try (var sql = first.createStatement()) {
                sql.execute("SELECT 1 FROM property_provider WHERE provider_id='owner' FOR UPDATE");
                sql.execute("INSERT INTO discount_policy(policy_id,provider_id,package_name,percentage) VALUES ('rush','owner','Rush',10)");
            }
            var second = pool.submit(() -> refused(null, discount("Rush", 10, null, true)).field());
            assertThrows(TimeoutException.class, () -> second.get(1, TimeUnit.SECONDS));
            first.commit();
            assertEquals("packageName", second.get(10, TimeUnit.SECONDS));
        }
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

    @Test void committedImageUploadCanBeRetriedAndDoesNotComeBackAfterRemoval() {
        var branch = catalogue.saveBranch("JP", owner.id(), null, new BranchInput("Tokyo", "Street", "JP-TYO"));
        var room = catalogue.saveRoom("JP", owner.id(), branch.branchId(), null, input(null, 2));
        var uploadId = UUID.randomUUID();
        var upload = new ImageUpload(new byte[]{1, 2}, "image/png", "Front door", uploadId, null);

        var original = catalogue.addImage("JP", owner.id(), room.roomId(), upload);
        assertEquals(List.of(original), catalogue.room("JP", owner.id(), room.roomId()).images());
        assertEquals(original, catalogue.addImage("JP", owner.id(), room.roomId(), upload));
        assertEquals(uploadId, original.uploadId());

        var otherContent = new ImageUpload(new byte[]{3, 4}, "image/png", "Front door", uploadId, null);
        assertEquals(CatalogueException.Kind.CONFLICT, assertThrows(CatalogueException.class,
                () -> catalogue.addImage("JP", owner.id(), room.roomId(), otherContent)).kind());
        catalogue.removeImage("JP", owner.id(), room.roomId(), original.imageId());
        assertEquals(CatalogueException.Kind.CONFLICT, assertThrows(CatalogueException.class,
                () -> catalogue.addImage("JP", owner.id(), room.roomId(), upload)).kind());
        assertTrue(catalogue.room("JP", owner.id(), room.roomId()).images().isEmpty());
    }

    @Test void catalogueEnforcesTheLastSlotAcrossConcurrentUploadsAndAllowsAtomicReplacement() throws Exception {
        var branch = catalogue.saveBranch("JP", owner.id(), null, new BranchInput("Tokyo", "Street", "JP-TYO"));
        var room = catalogue.saveRoom("JP", owner.id(), branch.branchId(), null, input(null, 2));
        for (int index = 0; index < 9; index++) {
            catalogue.addImage("JP", owner.id(), room.roomId(), new ImageUpload(new byte[]{1}, "image/png", "Photo " + index));
        }
        var start = new CountDownLatch(1);
        Callable<Boolean> add = () -> {
            assertTrue(start.await(5, TimeUnit.SECONDS));
            try {
                catalogue.addImage("JP", owner.id(), room.roomId(), new ImageUpload(new byte[]{2}, "image/png", "Last slot"));
                return true;
            } catch (CatalogueException exception) {
                assertEquals(CatalogueException.Kind.CONFLICT, exception.kind());
                return false;
            }
        };
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(add);
            var second = pool.submit(add);
            start.countDown();
            assertNotEquals(first.get(10, TimeUnit.SECONDS), second.get(10, TimeUnit.SECONDS));
        }

        var full = catalogue.room("JP", owner.id(), room.roomId()).images();
        assertEquals(10, full.size());
        assertEquals(CatalogueException.Kind.CONFLICT, assertThrows(CatalogueException.class,
                () -> catalogue.addImage("JP", owner.id(), room.roomId(),
                        new ImageUpload(new byte[]{3}, "image/png", "No slot"))).kind());
        var replaced = full.getFirst();
        var replacement = new ImageUpload(new byte[]{4}, "image/png", "New cover", UUID.randomUUID(), replaced.imageId());
        var saved = catalogue.addImage("JP", owner.id(), room.roomId(), replacement);
        assertEquals(saved, catalogue.addImage("JP", owner.id(), room.roomId(), replacement));
        assertEquals(CatalogueException.Kind.CONFLICT, assertThrows(CatalogueException.class,
                () -> catalogue.addImage("JP", owner.id(), room.roomId(),
                        new ImageUpload(new byte[]{5}, "image/png", "Stale replacement", UUID.randomUUID(), replaced.imageId()))).kind());

        var after = catalogue.room("JP", owner.id(), room.roomId()).images();
        assertEquals(saved, after.getFirst());
        assertEquals(full.subList(1, 10), after.subList(1, 10));
        assertThrows(CatalogueException.class, () -> catalogue.media("JP", replaced.imageId()));
        assertArrayEquals(new byte[]{4}, catalogue.media("JP", saved.imageId()).content());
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
}
