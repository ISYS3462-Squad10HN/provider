package squad10.group20.providerproperty;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Arrays;
import java.util.List;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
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
import squad10.group20.providerproperty.dto.PropertyMessages.RoomsRequest;
import squad10.group20.providerproperty.repository.JdbcCatalogueRepository;
import squad10.group20.providerproperty.repository.JdbcPropertyRepository;
import squad10.group20.providerproperty.service.CatalogueException;
import squad10.group20.providerproperty.service.PropertyServiceImpl;
import squad10.group20.providerproperty.service.UsdPrices;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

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

    private static java.time.Instant databaseNow() {
        return db.queryForObject("SELECT clock_timestamp()", java.time.OffsetDateTime.class).toInstant();
    }

    private RoomInput input(String policy, int quantity) {
        return new RoomInput("Double", "DOUBLE_BED", null, false, quantity, 2,
                new BigDecimal("12000"), "JPY", List.of("FREE_WIFI"), policy);
    }

    @Test void portalRoomIsSearchableOnlyInItsMarketAndForAnEligibleStay() throws Exception {
        var services = new squad10.group20.providerproperty.service.CatalogueServiceImpl(catalogue, property,
                org.mockito.Mockito.mock(squad10.group20.providerproperty.service.BookingRoomGuard.class));
        var search = new squad10.group20.providerproperty.service.PropertyServiceImpl(property,
                new squad10.group20.providerproperty.service.UsdPrices(new BigDecimal("150"), new BigDecimal("1350")));
        db.update("INSERT INTO market VALUES ('JP','JP-TYO','Tokyo','Asia/Tokyo') ON CONFLICT DO NOTHING");
        db.update("INSERT INTO market VALUES ('KR','KR-SEL','Seoul','Asia/Seoul') ON CONFLICT DO NOTHING");
        try (var factory = jakarta.validation.Validation.buildDefaultValidatorFactory()) {
            var portal = new squad10.group20.providerproperty.controller.PortalCatalogueController(services, factory.getValidator());
            var mvc = org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(portal,
                    new squad10.group20.providerproperty.controller.RoomSearchController(search, services)).build();
            String branch = mvc.perform(post("/api/branches").requestAttr("catalogueProvider", owner)
                    .contentType("application/json").content("""
                    {"name":"Tokyo test","address":"Street","cityId":"JP-TYO","countryCode":"JP"}
                    """)).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
            var json = new tools.jackson.databind.ObjectMapper();
            String id = json.readTree(branch).get("id").asString();
            mvc.perform(post("/api/branches/{id}/rooms", id).requestAttr("catalogueProvider", owner)
                    .contentType("application/json").content("""
                    {"name":"Observatory","description":"Moonlight","type":"DOUBLE_BED","count":3,
                    "maxGuests":2,"nightlyPrice":12000,"amenities":["FREE_WIFI"],"onPartnerSites":false}
                    """)).andExpect(status().isCreated()).andExpect(jsonPath("$.name").value("Observatory"));
            var stay = java.time.LocalDate.now().plusDays(1);
            for (String query : List.of("MOONLIGHT", "rIgIn")) {
                for (String city : List.of("JP-TYO", "KR-SEL")) {
                    var response = mvc.perform(get("/api/search/rooms").param("country", city.substring(0, 2))
                            .param("city", city).param("checkIn", stay.toString()).param("checkOut", stay.plusDays(1).toString())
                            .param("adults", "2").param("children", "0").param("rooms", "1").param("q", query))
                            .andExpect(status().isOk());
                    if (city.equals("JP-TYO")) response.andExpect(jsonPath("$.items[0].fromPrice").value(80));
                    else response.andExpect(jsonPath("$.items").isEmpty());
                }
            }
        }
    }

    @Test void firstBranchUsesCategoryFromAccount() {
        var newProvider = new Provider("new-provider", "New Hotel", "PROVIDER_RECEPTIONIST", "HOTEL", null);
        catalogue.syncProvider("JP", newProvider);
        var branch = catalogue.saveBranch("JP", newProvider.id(), null, new BranchInput("Tokyo", "Street", "JP-TYO"));
        assertNotNull(branch.branchId());
        catalogue.syncProvider("KR", newProvider);
    }

    @Test void roomRepliesPreservePublicIdsAndFilterTheMarketBeforeReadingAvailability() {
        var provider = new Provider("scoped-owner", "Scoped Hotel", "PROVIDER_RECEPTIONIST", "HOTEL", null);
        catalogue.syncProvider("JP", provider);
        db.update("INSERT INTO market VALUES ('JP','JP-TYO','Tokyo','Asia/Tokyo') ON CONFLICT DO NOTHING");
        db.update("INSERT INTO market VALUES ('JP','JP-OSA','Osaka','Asia/Tokyo') ON CONFLICT DO NOTHING");
        var tokyo = catalogue.saveBranch("JP", provider.id(), null, new BranchInput("Tokyo", "Tokyo address", "JP-TYO"));
        var osaka = catalogue.saveBranch("JP", provider.id(), null, new BranchInput("Osaka", "Osaka address", "JP-OSA"));
        var tokyoRoom = catalogue.saveRoom("JP", provider.id(), tokyo.branchId(), null, input(null, 3));
        catalogue.saveRoom("JP", provider.id(), osaka.branchId(), null, input(null, 2));
        var image = catalogue.addImage("JP", provider.id(), tokyoRoom.roomId(),
                new ImageUpload(new byte[] {1, 2}, "image/png", null));
        var service = new PropertyServiceImpl(property, new UsdPrices(new BigDecimal("150"), new BigDecimal("1350")));

        var undated = service.rooms(new RoomsRequest(provider.id(), null, null, null, null, "JP-TYO"));
        assertEquals("SUCCESS", undated.status(), () -> String.valueOf(undated.error()));
        assertEquals(provider.id(), undated.providerId());
        assertEquals("JP-TYO", undated.cityCode());
        assertEquals(1, undated.rooms().size());
        var listing = undated.rooms().getFirst();
        assertEquals(tokyoRoom.roomId(), listing.roomId());
        assertEquals(tokyo.branchId(), listing.branchId());
        assertEquals("Tokyo address", listing.branchAddress());
        assertEquals(3, listing.availableQuantity());
        assertEquals(0, new BigDecimal("80.00").compareTo(listing.pricePerNight()));
        assertEquals(List.of(image.url()), listing.images());

        var wrongMarket = service.rooms(new RoomsRequest(provider.id(), tokyoRoom.roomId(), null, null, null, "JP-OSA"));
        assertEquals("NOT_FOUND", wrongMarket.status());
        assertEquals("JP-OSA", wrongMarket.cityCode());
        assertTrue(wrongMarket.rooms().isEmpty());

        var start = LocalDate.now(ZoneId.of("Asia/Tokyo")).plusDays(1);
        catalogue.saveInventory("JP", provider.id(), tokyoRoom.roomId(), List.of(new InventoryDay(start.plusDays(1), 0)));
        var soldOut = service.rooms(new RoomsRequest(provider.id(), tokyoRoom.roomId(), start, start.plusDays(2), null, "JP-TYO"));
        assertEquals("SUCCESS", soldOut.status());
        assertEquals(0, soldOut.rooms().getFirst().availableQuantity());
        catalogue.archiveRoom("JP", provider.id(), tokyoRoom.roomId());
        assertEquals("NOT_FOUND",
                service.rooms(new RoomsRequest(provider.id(), tokyoRoom.roomId(), null, null, null, "JP-TYO")).status());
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
        catalogue.saveInventory("JP", owner.id(), room.roomId(), List.of(new InventoryDay(today.plusDays(1), 0)));
        assertEquals(0, property.listings("JP", "JP-TYO", owner.id(), room.roomId(), today, today.plusDays(2)).getFirst().availableQuantity());
        assertThrows(CatalogueException.class, () -> catalogue.saveRoom("JP", owner.id(), null, room.roomId(), input(policy.policyId(), 1)));
        assertThrows(CatalogueException.class, () -> catalogue.saveRoom("JP", other.id(), null, room.roomId(), input(null, 1)));
        var ended = catalogue.savePolicy("JP", owner.id(), policy.policyId(),
                new PolicyInput("Saver", null, BigDecimal.TEN, null, null, false));
        assertNotNull(ended.createdAt());
        assertNotNull(ended.endedAt());
        catalogue.saveInventory("JP", owner.id(), room.roomId(), List.of(new InventoryDay(today.plusDays(1), 1)));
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

    @Test void reducingQuantityPreservesInventoryHeldByBooking() {
        var room = newRoom(6);
        LocalDate date = LocalDate.now(ZoneId.of("Asia/Tokyo")).plusDays(1);
        catalogue.saveInventory("JP", owner.id(), room.roomId(), List.of(new InventoryDay(date, 5)));
        assertTrue(catalogue.withOwnerLock("JP", owner.id(), () ->
                catalogue.holdInventory("JP", "resize-booking-hold", owner.id(), room.roomId(),
                        date, date.plusDays(2), 4, () -> true)));
        assertThrows(CatalogueException.class, () ->
                catalogue.saveRoom("JP", owner.id(), null, room.roomId(), input(null, 4)));
        assertEquals(6, catalogue.room("JP", owner.id(), room.roomId()).listedQuantity());
        assertEquals(5, catalogue.saveRoom("JP", owner.id(), null, room.roomId(), input(null, 5)).listedQuantity());
        var night = property.listings("JP", "JP-KYO", owner.id(), room.roomId(), date, date.plusDays(1)).getFirst();
        assertEquals(0, night.availableQuantity());
    }

    @Test void archivingABranchPreservesTheRoomsInventoryHold() {
        var branch = catalogue.saveBranch("JP", owner.id(), null, new BranchInput("Held room", "Street", "JP-TYO"));
        var room = catalogue.saveRoom("JP", owner.id(), branch.branchId(), null, input(null, 2));
        var checkIn = LocalDate.now(ZoneId.of("Asia/Tokyo")).plusDays(1);
        String allocationId = UUID.randomUUID().toString();
        assertTrue(catalogue.withOwnerLock("JP", owner.id(), () -> catalogue.holdInventory(
                "JP", allocationId, owner.id(), room.roomId(), checkIn, checkIn.plusDays(1), 1, () -> true)));

        catalogue.archiveBranch("JP", owner.id(), branch.branchId());
        assertTrue(catalogue.archivedRooms("JP", owner.id()).stream()
                .anyMatch(archived -> archived.roomId().equals(room.roomId())));
        assertEquals(Boolean.FALSE, db.queryForObject(
                "SELECT released FROM room_allocation WHERE allocation_id=?", Boolean.class, allocationId));
        catalogue.releaseInventory("JP", allocationId);
        assertEquals(Boolean.TRUE, db.queryForObject(
                "SELECT released FROM room_allocation WHERE allocation_id=?", Boolean.class, allocationId));
    }

    @Test void photoLimitAppliesToUploadsAndRemovingOneFreesASlot() {
        var room = newRoom(2);
        var upload = new ImageUpload(new byte[] {1, 2}, "image/png", null);
        for (int i = 0; i < 10; i++) catalogue.addImage("JP", owner.id(), room.roomId(), upload);

        assertEquals(CatalogueException.Kind.CONFLICT, assertThrows(CatalogueException.class,
                () -> catalogue.addImage("JP", owner.id(), room.roomId(), upload)).kind());
        var images = catalogue.room("JP", owner.id(), room.roomId()).images();
        assertEquals(10, images.size());
        catalogue.removeImage("JP", owner.id(), room.roomId(), images.getFirst().imageId());
        catalogue.addImage("JP", owner.id(), room.roomId(), upload);
        assertEquals(10, catalogue.room("JP", owner.id(), room.roomId()).images().size());
    }

    @Test void expiredPackagesCannotBeAssignedFromEitherRoomOrPackageEditing() {
        var room = newRoom(2);
        var otherRoom = newRoom(2);
        var policy = catalogue.savePolicy("JP", owner.id(), null, discount("Assignment expiry", 10, null, true));
        catalogue.saveRoom("JP", owner.id(), null, room.roomId(), input(policy.policyId(), 2));
        catalogue.savePolicy("JP", owner.id(), policy.policyId(), discount("Assignment expiry", 10,
                LocalDate.now(ZoneId.of("Asia/Tokyo")).minusDays(1), true));

        assertEquals(CatalogueException.Kind.CONFLICT, assertThrows(CatalogueException.class,
                () -> catalogue.saveRoom("JP", owner.id(), null, otherRoom.roomId(), input(policy.policyId(), 2))).kind());
        assertThrows(CatalogueException.class,
                () -> catalogue.savePolicyRooms("JP", owner.id(), policy.policyId(), List.of(otherRoom.roomId())));
        assertNull(catalogue.room("JP", owner.id(), otherRoom.roomId()).policyId());
        assertEquals(policy.policyId(), catalogue.saveRoom("JP", owner.id(), null, room.roomId(),
                input(policy.policyId(), 3)).policyId());
        assertNull(catalogue.saveRoom("JP", owner.id(), null, room.roomId(), input(null, 3)).policyId());
    }

    @Test void replacingPolicyRoomsIsAtomicAndPreservesHistory() {
        var branch = catalogue.saveBranch("JP", owner.id(), null, new BranchInput("Assignment", "Street", "JP-TYO"));
        var otherBranch = catalogue.saveBranch("JP", other.id(), null, new BranchInput("Other", "Street", "JP-TYO"));
        var policy = catalogue.savePolicy("JP", owner.id(), null,
                new PolicyInput("Assignment saver", null, BigDecimal.TEN, null, null, true));
        var first = catalogue.saveRoom("JP", owner.id(), branch.branchId(), null, input(null, 2));
        var second = catalogue.saveRoom("JP", owner.id(), branch.branchId(), null, input(null, 2));
        var foreign = catalogue.saveRoom("JP", other.id(), otherBranch.branchId(), null, input(null, 2));

        catalogue.savePolicyRooms("JP", owner.id(), policy.policyId(), List.of(first.roomId()));
        var assigned = databaseNow();
        assertThrows(CatalogueException.class, () -> catalogue.savePolicyRooms("JP", owner.id(),
                policy.policyId(), List.of(second.roomId(), foreign.roomId())));
        assertEquals(policy.policyId(), catalogue.room("JP", owner.id(), first.roomId()).policyId());
        assertNull(catalogue.room("JP", owner.id(), second.roomId()).policyId());

        catalogue.savePolicyRooms("JP", owner.id(), policy.policyId(), List.of(second.roomId()));
        assertNull(catalogue.room("JP", owner.id(), first.roomId()).policyId());
        var updated = catalogue.room("JP", owner.id(), second.roomId());
        assertEquals(policy.policyId(), updated.policyId());
        assertEquals(0, second.nightlyPrice().compareTo(updated.nightlyPrice()));
        assertTrue(catalogue.historicalPolicy("JP", first.roomId(), assigned).orElseThrow().active());
        assertTrue(catalogue.historicalPolicy("JP", first.roomId(), databaseNow()).isEmpty());

        catalogue.savePolicy("JP", owner.id(), policy.policyId(),
                new PolicyInput("Assignment saver", null, BigDecimal.TEN, null, null, false));
        assertThrows(CatalogueException.class, () -> catalogue.savePolicyRooms("JP", owner.id(),
                policy.policyId(), List.of(first.roomId())));
    }

    @Test void changedRoomAssignmentRejectsTheWholeTransferUntilReconfirmed() {
        var branch = catalogue.saveBranch("JP", owner.id(), null,
                new BranchInput("Transfer", "Street", "JP-TYO"));
        var target = catalogue.savePolicy("JP", owner.id(), null,
                new PolicyInput("Transfer target", null, BigDecimal.TEN, null, null, true));
        var source = catalogue.savePolicy("JP", owner.id(), null,
                new PolicyInput("Other session", null, BigDecimal.TEN, null, null, true));
        var old = catalogue.saveRoom("JP", owner.id(), branch.branchId(), null, input(target.policyId(), 2));
        var first = catalogue.saveRoom("JP", owner.id(), branch.branchId(), null, input(null, 2));
        var second = catalogue.saveRoom("JP", owner.id(), branch.branchId(), null, input(null, 2));
        var selected = List.of(first.roomId(), second.roomId());
        Map<String, String> expected = new HashMap<>();
        expected.put(first.roomId(), null);
        expected.put(second.roomId(), null);

        catalogue.savePolicyRooms("JP", owner.id(), source.policyId(), List.of(second.roomId()));
        var refused = assertThrows(CatalogueException.class,
                () -> catalogue.savePolicyRooms("JP", owner.id(), target.policyId(), selected, expected));
        assertEquals(CatalogueException.Kind.CONFLICT, refused.kind());
        assertEquals("expectedPolicies", refused.field());
        assertEquals(target.policyId(), catalogue.room("JP", owner.id(), old.roomId()).policyId());
        assertNull(catalogue.room("JP", owner.id(), first.roomId()).policyId());
        assertEquals(source.policyId(), catalogue.room("JP", owner.id(), second.roomId()).policyId());

        expected.put(second.roomId(), source.policyId());
        catalogue.savePolicyRooms("JP", owner.id(), target.policyId(), selected, expected);
        assertNull(catalogue.room("JP", owner.id(), old.roomId()).policyId());
        assertEquals(target.policyId(), catalogue.room("JP", owner.id(), first.roomId()).policyId());
        assertEquals(target.policyId(), catalogue.room("JP", owner.id(), second.roomId()).policyId());
    }

    @Test void policyAndAssignmentHistorySurviveEditsCancellationAndArchive() {
        var branch = catalogue.saveBranch("JP", owner.id(), null, new BranchInput("History", "Street", "JP-TYO"));
        var policy = catalogue.savePolicy("JP", owner.id(), null,
                new PolicyInput("History saver", null, BigDecimal.TEN, null, null, true));
        var room = catalogue.saveRoom("JP", owner.id(), branch.branchId(), null, input(policy.policyId(), 2));
        var before = databaseNow();
        var edited = catalogue.savePolicy("JP", owner.id(), policy.policyId(),
                new PolicyInput("History saver", null, new BigDecimal("20"), null, null, true));
        var afterEdit = databaseNow();
        assertEquals(policy.revision() + 1, edited.revision());
        assertEquals(0, catalogue.historicalPolicy("JP", room.roomId(), before).orElseThrow()
                .percentage().compareTo(BigDecimal.TEN));
        assertEquals(edited.revision(), catalogue.historicalPolicy("JP", room.roomId(), afterEdit).orElseThrow().revision());
        catalogue.savePolicy("JP", owner.id(), policy.policyId(),
                new PolicyInput("History saver", null, new BigDecimal("20"), null, null, false));
        var afterCancel = databaseNow();
        assertFalse(catalogue.historicalPolicy("JP", room.roomId(), afterCancel).orElseThrow().active());
        catalogue.archiveRoom("JP", owner.id(), room.roomId());
        assertTrue(catalogue.historicalPolicy("JP", room.roomId(), before).orElseThrow().active());
        assertTrue(catalogue.historicalPolicy("JP", room.roomId(), databaseNow()).isEmpty());
    }

    @Test void concurrentCancellationAndDelayedVerificationRetainOriginalDiscount() throws Exception {
        db.update("INSERT INTO market VALUES ('JP','JP-TYO','Tokyo','Asia/Tokyo') ON CONFLICT DO NOTHING");
        var branch = catalogue.saveBranch("JP", owner.id(), null, new BranchInput("Concurrent", "Street", "JP-TYO"));
        var policy = catalogue.savePolicy("JP", owner.id(), null,
                new PolicyInput("Concurrent Saver", null, BigDecimal.TEN, null, null, true));
        var room = catalogue.saveRoom("JP", owner.id(), branch.branchId(), null, input(policy.policyId(), 2));
        var submitted = databaseNow();
        var cancellationWritten = new java.util.concurrent.CountDownLatch(1);
        var submissionStarted = new java.util.concurrent.CountDownLatch(1);
        try (var pool = java.util.concurrent.Executors.newFixedThreadPool(2)) {
            var cancellation = pool.submit(() -> catalogue.withOwnerLock("JP", owner.id(), () -> {
                var ended = catalogue.savePolicy("JP", owner.id(), policy.policyId(),
                        new PolicyInput("Concurrent Saver", null, BigDecimal.TEN, null, null, false));
                cancellationWritten.countDown();
                await(submissionStarted);
                return ended;
            }));
            await(cancellationWritten);
            var submission = pool.submit(() -> {
                submissionStarted.countDown();
                return catalogue.roomPolicy("JP", room.roomId(), submitted).orElseThrow();
            });
            var ended = cancellation.get(5, java.util.concurrent.TimeUnit.SECONDS);
            var original = submission.get(5, java.util.concurrent.TimeUnit.SECONDS);
            assertTrue(original.active());
            assertEquals(policy.revision(), original.revision());
            var current = catalogue.historicalPolicy("JP", room.roomId(), databaseNow()).orElseThrow();
            assertEquals(ended.revision(), current.revision());
            assertFalse(current.active());
        }

        var service = new squad10.group20.providerproperty.service.CatalogueServiceImpl(catalogue, property,
                org.mockito.Mockito.mock(squad10.group20.providerproperty.service.BookingRoomGuard.class));
        // The receipt is replayed after both membership expiry and policy cancellation.
        var sentAt = submitted.minusNanos(1);
        var evidence = new DiscountEvidence("JP", room.roomId(), owner.id(), policy.policyId(), policy.revision(),
                BigDecimal.TEN, "Asia/Tokyo", "PREMIUM", submitted, sentAt, 12000L, 1200L, 10800L);
        var verification = new squad10.group20.providerproperty.controller.InternalPolicyController(service, "test-policy-key");
        var mvc = org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(verification).build();
        var json = new tools.jackson.databind.ObjectMapper();
        for (int attempt = 0; attempt < 2; attempt++) {
            mvc.perform(post("/internal/room-policy/verify")
                    .header("Authorization", "Bearer test-policy-key")
                    .contentType("application/json").content(json.writeValueAsString(evidence)))
                    .andExpect(status().isOk()).andExpect(content().string("true"));
        }
        var lateCapture = new DiscountEvidence("JP", room.roomId(), owner.id(), policy.policyId(), policy.revision(),
                BigDecimal.TEN, "Asia/Tokyo", "PREMIUM", submitted, submitted, 12000L, 1200L, 10800L);
        assertFalse(service.verifyDiscount(lateCapture));
    }

    private static void await(java.util.concurrent.CountDownLatch latch) {
        try {
            assertTrue(latch.await(5, java.util.concurrent.TimeUnit.SECONDS), "Timed out waiting for concurrent action");
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            fail(interrupted);
        }
    }
}
