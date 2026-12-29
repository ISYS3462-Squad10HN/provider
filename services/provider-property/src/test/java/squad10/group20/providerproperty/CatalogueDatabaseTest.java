package squad10.group20.providerproperty;

import com.zaxxer.hikari.HikariDataSource;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import squad10.group20.providerproperty.config.ProviderAccess.Provider;
import squad10.group20.providerproperty.controller.CatalogueController;
import squad10.group20.providerproperty.controller.CatalogueErrors;
import squad10.group20.providerproperty.dto.Catalogue.*;
import squad10.group20.providerproperty.dto.PropertyMessages.*;
import squad10.group20.providerproperty.repository.JdbcCatalogueRepository;
import squad10.group20.providerproperty.repository.JdbcPropertyRepository;
import squad10.group20.providerproperty.service.CatalogueServiceImpl;
import squad10.group20.providerproperty.service.PropertyServiceImpl;
import squad10.group20.providerproperty.service.UsdPrices;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Search, old data and connections against PostgreSQL, each test in a schema of its own. */
@EnabledIfEnvironmentVariable(named = "PROPERTY_TEST_JDBC_URL", matches = ".+")
class CatalogueDatabaseTest {
    private static final String USER = System.getenv("PROPERTY_TEST_DB_USER");
    private static final String PASSWORD = System.getenv("PROPERTY_TEST_DB_PASSWORD");
    private static final LocalDate TODAY = LocalDate.now(ZoneId.of("Asia/Tokyo"));
    private final String schema = "db_" + UUID.randomUUID().toString().replace("-", "");
    private JdbcTemplate admin;
    private DataSource source;
    private JdbcTemplate db;

    @BeforeEach void newSchema() {
        String url = System.getenv("PROPERTY_TEST_JDBC_URL");
        admin = new JdbcTemplate(new DriverManagerDataSource(url, USER, PASSWORD));
        admin.execute("CREATE SCHEMA " + schema);
        source = new DriverManagerDataSource(url(), USER, PASSWORD);
        db = new JdbcTemplate(source);
    }

    @AfterEach void dropSchema() { admin.execute("DROP SCHEMA " + schema + " CASCADE"); }

    private String url() {
        String url = System.getenv("PROPERTY_TEST_JDBC_URL");
        return url + (url.contains("?") ? "&" : "?") + "currentSchema=" + schema;
    }

    private void createTables() {
        new ResourceDatabasePopulator(new ClassPathResource("directory.sql"), new ClassPathResource("property.sql")).execute(source);
        db.update("INSERT INTO market(country_code,city_code,name,time_zone) VALUES ('JP','JP-TYO','Tokyo','Asia/Tokyo') ON CONFLICT DO NOTHING");
    }

    private static Provider provider(String id, String name) {
        return new Provider(id, name, "PROVIDER_RECEPTIONIST", "HOTEL", null);
    }

    private static RoomInput room(String name, String type, int quantity, int guests, String price, List<String> amenities, String policy) {
        return new RoomInput(name, type, null, false, quantity, guests, new BigDecimal(price), "JPY", amenities, policy);
    }

    private static SearchRequest search(String mode, String q, List<String> types, List<String> amenities,
            LocalDate in, LocalDate out, Integer rooms, Integer adults, String cursor, int limit) {
        return new SearchRequest(mode, q, "Tokyo", "JP", "JP-TYO", types, null, amenities, in, out, rooms, adults, null, cursor, limit);
    }

    private PropertyServiceImpl service() {
        return new PropertyServiceImpl(new JdbcPropertyRepository(source, source, source, "https://pp.example"),
                new UsdPrices(BigDecimal.valueOf(150), BigDecimal.valueOf(1400)));
    }

    private static List<String> ids(SearchReply reply) {
        assertEquals("SUCCESS", reply.status(), () -> String.valueOf(reply.error()));
        return reply.items().stream().map(ProviderSummary::providerId).toList();
    }

    // ---- What a customer finds

    @Test void searchCountsOnlyRoomsThatAreFreeEveryNight() {
        createTables();
        var catalogue = new JdbcCatalogueRepository(source, source, source, "https://pp.example");
        catalogue.syncProvider("JP", provider("a", "Akane"));
        String branch = catalogue.saveBranch("JP", "a", null, new BranchInput("B", "x", "JP-TYO")).branchId();
        String room = catalogue.saveRoom("JP", "a", branch, null, room("Double", "DOUBLE_BED", 5, 2, "15000", List.of("KITCHEN"), null)).roomId();
        LocalDate in = TODAY.plusDays(10), out = in.plusDays(3);
        var service = service();

        assertEquals(5, service.search(search(null, null, null, null, in, out, 1, 2, null, 10)).items().getFirst().totalAvailableRooms());
        catalogue.saveInventory("JP", "a", room, List.of(new InventoryDay(in.plusDays(1), 2), new InventoryDay(out, 0)));
        var reply = service.search(search(null, null, null, null, in, out, 2, 4, null, 10));
        assertEquals(2, reply.items().getFirst().totalAvailableRooms());
        assertEquals(new BigDecimal("100.00"), reply.items().getFirst().startingPricePerNight());
        assertEquals(List.of(), ids(service.search(search(null, null, null, null, in, out, 3, 4, null, 10))));
        assertEquals(List.of(), ids(service.search(search(null, null, null, null, in, out, 2, 5, null, 10))));
        assertEquals(List.of(), service.rooms(new RoomsRequest("a", null, in, out, 3)).rooms());
        assertEquals("SUCCESS", service.rooms(new RoomsRequest("a", null, in, out, 3)).status());

        catalogue.archiveRoom("JP", "a", room);
        assertEquals(List.of(), ids(service.search(search(null, null, null, null, null, null, null, null, null, 10))));
        assertEquals("NOT_FOUND", service.rooms(new RoomsRequest("a", null, null, null, null)).status());
    }

    @Test void searchTermsAndFiltersWorkTogether() {
        createTables();
        var catalogue = new JdbcCatalogueRepository(source, source, source, "https://pp.example");
        for (String[] p : new String[][] {{"a", "Akane", "DOUBLE_BED", "KITCHEN"}, {"b", "Botan", "BUNK_BED", "FREE_WIFI"}, {"c", "100% Inn_1", "SINGLE_TWIN_BED", "PETS_ALLOWED"}}) {
            catalogue.syncProvider("JP", provider(p[0], p[1]));
            String branch = catalogue.saveBranch("JP", p[0], null, new BranchInput("B", "x", "JP-TYO")).branchId();
            catalogue.saveRoom("JP", p[0], branch, null, room("Room", p[2], 1, 2, "100", List.of(p[3]), null));
        }
        var service = service();
        assertEquals(List.of("a"), ids(service.search(search(null, "KITCHEN", null, null, null, null, null, null, null, 10))));
        assertEquals(List.of("a", "b"), ids(service.search(search(null, "akane", List.of("BUNK_BED"), null, null, null, null, null, null, 10))));
        assertEquals(List.of(), ids(service.search(search("EXACT", "akane", List.of("BUNK_BED"), null, null, null, null, null, null, 10))));
        // Special characters are ordinary text, not wildcards or SQL.
        assertEquals(List.of("c"), ids(service.search(search("EXACT", "%", null, null, null, null, null, null, null, 10))));
        assertEquals(List.of(), ids(service.search(search("EXACT", "' OR 1=1 --", null, null, null, null, null, null, null, 10))));
    }

    @Test void pagesShowEveryProviderOnce() {
        createTables();
        var catalogue = new JdbcCatalogueRepository(source, source, source, "https://pp.example");
        for (int i = 0; i < 7; i++) {
            catalogue.syncProvider("JP", provider("p" + i, "Same name"));
            String branch = catalogue.saveBranch("JP", "p" + i, null, new BranchInput("B", "x", "JP-TYO")).branchId();
            catalogue.saveRoom("JP", "p" + i, branch, null, room("Room", "DOUBLE_BED", 1, 2, "100", List.of(), null));
        }
        var seen = new ArrayList<String>();
        String cursor = null;
        for (int page = 0; page < 10; page++) {
            var reply = service().search(search(null, null, null, null, null, null, null, null, cursor, 3));
            seen.addAll(ids(reply));
            cursor = reply.nextCursor();
            assertEquals(cursor != null, reply.hasMore());
            if (cursor == null) break;
        }
        assertEquals(List.of("p0", "p1", "p2", "p3", "p4", "p5", "p6"), seen);
    }

    @Test void onlyAPackageThatRunsTodayIsOffered() {
        createTables();
        var catalogue = new JdbcCatalogueRepository(source, source, source, "https://pp.example");
        catalogue.syncProvider("JP", provider("a", "Akane"));
        String branch = catalogue.saveBranch("JP", "a", null, new BranchInput("B", "x", "JP-TYO")).branchId();
        String room = catalogue.saveRoom("JP", "a", branch, null, room("R", "DOUBLE_BED", 1, 2, "100", List.of(), null)).roomId();
        Object[][] cases = {{TODAY, TODAY, true}, {TODAY.minusDays(1), null, true}, {null, null, true}, {TODAY.plusDays(1), null, false}};
        for (Object[] c : cases) {
            String policy = catalogue.savePolicy("JP", "a", null, new PolicyInput("P" + UUID.randomUUID(), null, BigDecimal.TEN,
                    (LocalDate) c[0], (LocalDate) c[1], true)).policyId();
            catalogue.savePolicyRooms("JP", "a", policy, List.of(room));
            var offered = service().rooms(new RoomsRequest("a", null, null, null, null)).rooms().getFirst().discountPolicy();
            assertEquals(c[2], offered != null, c[0] + " to " + c[1]);
        }
    }

    @Test void theSameRequestKeyIsBoundToOnePayload() {
        createTables();
        var service = service();
        assertTrue(service.bindRequest("search", "0123456789abcdef", "one"));
        assertTrue(service.bindRequest("search", "0123456789abcdef", "one"));
        assertFalse(service.bindRequest("search", "0123456789abcdef", "two"));
        assertTrue(service.bindRequest("rooms", "0123456789abcdef", "two"));
    }

    // ---- Data written by an earlier version

    @Test void anOldDatabaseIsUpgradedWithoutLosingAnything() throws IOException {
        String script = new ClassPathResource("property.sql").getContentAsString(StandardCharsets.UTF_8);
        String firstVersion = script.substring(0, script.indexOf("ALTER TABLE"));
        new ResourceDatabasePopulator(new ClassPathResource("directory.sql"),
                new ByteArrayResource(firstVersion.getBytes(StandardCharsets.UTF_8))).execute(source);
        db.execute("""
                INSERT INTO property_provider(provider_id,provider_name,category) VALUES ('a','Akane','HOTEL');
                INSERT INTO property_branch(branch_id,provider_id,city_code,address) VALUES ('b','a','JP-TYO','1 Street');
                INSERT INTO discount_policy(policy_id,provider_id,package_name,percentage,active) VALUES ('old','a','Old',10,false);
                INSERT INTO property_room(room_id,branch_id,room_name,room_type,listed_quantity,max_guests,nightly_usd,archived)
                    VALUES ('open','b','Open','DOUBLE_BED',2,2,80.50,false),('gone','b','Gone','BUNK_BED',1,1,10,true);
                INSERT INTO room_image(room_id,display_order,image_url) VALUES ('open',0,'https://old.example/1.jpg');
                INSERT INTO room_amenity(room_id,amenity) VALUES ('open','KITCHEN');
                INSERT INTO room_inventory_day VALUES ('open',DATE '2027-01-01',1);
                INSERT INTO provider_route(provider_id,country_code) VALUES ('a','JP');
                """);

        createTables();
        createTables(); // Every start runs the script again.

        db.update("UPDATE property_branch SET currency='JPY' WHERE currency IS NULL");
        var catalogue = new JdbcCatalogueRepository(source, source, source, "https://pp.example");
        assertEquals("1 Street", catalogue.branches("JP", "a").getFirst().name());
        var rooms = catalogue.rooms("JP", "a", "b");
        assertEquals(1, rooms.size());
        assertEquals("USD", rooms.getFirst().currency());
        assertEquals("https://old.example/1.jpg", rooms.getFirst().images().getFirst().url());
        assertEquals(List.of("KITCHEN"), rooms.getFirst().amenities());
        assertEquals(1, catalogue.inventory("JP", "a", "open", LocalDate.of(2027, 1, 1), LocalDate.of(2027, 1, 1)).size());
        assertEquals("gone", catalogue.archivedRooms("JP", "a").getFirst().roomId());
        assertNotNull(catalogue.policies("JP", "a").getFirst().endedAt());
        var offered = service().rooms(new RoomsRequest("a", null, null, null, null)).rooms().getFirst();
        assertEquals(new BigDecimal("80.50"), offered.pricePerNight());
        assertEquals(List.of("https://old.example/1.jpg"), offered.images());
    }

    // ---- Connections

    @Test
    void readingRoomsNeedsOneConnection() {
        createTables();
        var writer = new JdbcCatalogueRepository(source, source, source, "https://pp.example");
        writer.syncProvider("JP", provider("a", "Akane"));
        String branch = writer.saveBranch("JP", "a", null, new BranchInput("B", "x", "JP-TYO")).branchId();
        String room = writer.saveRoom("JP", "a", branch, null, room("R", "DOUBLE_BED", 1, 2, "100", List.of("KITCHEN"), null)).roomId();
        String second = writer.saveRoom("JP", "a", branch, null, room("S", "BUNK_BED", 1, 2, "100", List.of("FREE_WIFI", "PETS_ALLOWED"), null)).roomId();
        writer.addImage("JP", "a", second, new ImageUpload(new byte[] {1}, "image/png", "View"));
        try (var pool = new HikariDataSource()) {
            pool.setJdbcUrl(url());
            pool.setUsername(USER);
            pool.setPassword(PASSWORD);
            pool.setMaximumPoolSize(1);
            pool.setConnectionTimeout(500);
            var reader = new JdbcCatalogueRepository(pool, pool, pool, "https://pp.example");
            assertDoesNotThrow(() -> reader.room("JP", "a", room));
            var rooms = assertDoesNotThrow(() -> reader.rooms("JP", "a", branch));
            assertEquals(List.of(room, second), rooms.stream().map(r -> r.roomId()).toList());
            // Each room has its own amenities and photos.
            assertEquals(List.of("KITCHEN"), rooms.getFirst().amenities());
            assertEquals(List.of(), rooms.getFirst().images());
            assertEquals(List.of("FREE_WIFI", "PETS_ALLOWED"), rooms.getLast().amenities());
            assertEquals("View", rooms.getLast().images().getFirst().caption());
        }
    }

    @Test
    void aSaveWhileTheDatabaseIsDownIsReportedAsUnavailable() throws Exception {
        createTables();
        DataSource down = new DriverManagerDataSource() {
            @Override public java.sql.Connection getConnection() throws SQLException { throw new SQLException("down"); }
        };
        var catalogue = new JdbcCatalogueRepository(source, down, source, "https://pp.example");
        var service = new CatalogueServiceImpl(catalogue, new JdbcPropertyRepository(source, source, source, "https://pp.example"),
                org.mockito.Mockito.mock(squad10.group20.providerproperty.service.BookingRoomGuard.class));
        var mvc = MockMvcBuilders.standaloneSetup(new CatalogueController(service)).setControllerAdvice(new CatalogueErrors()).build();
        for (var request : List.of(get("/api/catalogue/JP/branches"), delete("/api/catalogue/JP/branches/b"), post("/api/catalogue/JP/branches")
                .contentType("application/json").content("{\"name\":\"B\",\"address\":\"x\",\"cityCode\":\"JP-TYO\"}")))
            mvc.perform(request.requestAttr("catalogueProvider", provider("a", "Akane"))).andExpect(status().isServiceUnavailable())
                    .andExpect(jsonPath("$.message").value("Catalogue unavailable."));
    }
}
