package squad10.group20.providerproperty.repository;

import java.security.SecureRandom;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.support.TransactionTemplate;
import squad10.group20.providerproperty.config.ProviderAccess.Provider;
import squad10.group20.providerproperty.dto.Catalogue.*;
import squad10.group20.providerproperty.service.CatalogueException;

@Repository
public class JdbcCatalogueRepository implements CatalogueRepository {
    private record Shard(JdbcTemplate jdbc, TransactionTemplate transaction) {
        Shard(DataSource source) {
            this(new JdbcTemplate(source), new TransactionTemplate(new DataSourceTransactionManager(source)));
        }
    }

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int MAX_ROOM_IMAGES = 10;
    private final JdbcTemplate directory;
    private final Map<String, Shard> shards;
    private final String publicUrl;

    public JdbcCatalogueRepository(@Qualifier("directoryDataSource") DataSource directory,
            @Qualifier("jpDataSource") DataSource jp, @Qualifier("krDataSource") DataSource kr,
            @Value("${property.public-url}") String publicUrl) {
        this.directory = new JdbcTemplate(directory);
        this.shards = Map.of("JP", new Shard(jp), "KR", new Shard(kr));
        this.publicUrl = publicUrl.replaceAll("/+$", "");
    }

    private static String zone(String country) { return country.equals("JP") ? "Asia/Tokyo" : "Asia/Seoul"; }

    private JdbcTemplate db(String country) { return shards.get(country).jdbc(); }

    private <T> T write(String country, String owner, boolean create, Supplier<T> action) {
        Shard shard = shards.get(country);
        return shard.transaction().execute(status -> {
            if (!create && shard.jdbc().queryForList(
                    "SELECT provider_id FROM property_provider WHERE provider_id=? AND NOT archived FOR UPDATE",
                    String.class, owner).isEmpty()) throw missing();
            return action.get();
        });
    }

    @Override
    public <T> T withOwnerLock(String country, String owner, Supplier<T> work) {
        return write(country, owner, false, work);
    }

    public boolean holdInventory(String country, String id, String provider, String room, LocalDate in, LocalDate out,
            int quantity, Supplier<Boolean> available) {
        lockAllocation(country,id);
        if (Boolean.TRUE.equals(db(country).queryForObject(
                "SELECT EXISTS(SELECT 1 FROM room_allocation_release WHERE allocation_id=?)",Boolean.class,id)))
            return false;
        var prior = db(country).queryForList("""
                SELECT NOT released AND provider_id=? AND room_id=? AND check_in=? AND check_out=? AND quantity=?
                FROM room_allocation WHERE allocation_id=?
                """, Boolean.class, provider, room, in, out, quantity, id);
        if (!prior.isEmpty()) return prior.getFirst();
        if (!available.get()) return false;
        db(country).update("""
                INSERT INTO room_allocation(allocation_id,provider_id,room_id,check_in,check_out,quantity)
                VALUES (?,?,?,?,?,?)
                """,id,provider,room,in,out,quantity);
        return true;
    }

    public void releaseInventory(String country, String id) {
        shards.get(country).transaction().executeWithoutResult(status -> {
            lockAllocation(country,id);
            db(country).update("INSERT INTO room_allocation_release VALUES (?) ON CONFLICT DO NOTHING",id);
            db(country).update("UPDATE room_allocation SET released=true WHERE allocation_id=?",id);
        });
    }

    private void lockAllocation(String country,String id) {
        db(country).query("SELECT pg_advisory_xact_lock(hashtextextended(?,0))",
                (org.springframework.jdbc.core.RowCallbackHandler) ignored -> {},id);
    }

    private static String id() {
        long time = System.currentTimeMillis() & 0xffffffffffffL;
        long high = (time << 16) | 0x7000L | (RANDOM.nextInt(4096));
        long low = (RANDOM.nextLong() & 0x3fffffffffffffffL) | 0x8000000000000000L;
        return new UUID(high, low).toString();
    }

    private static CatalogueException missing() { return new CatalogueException(CatalogueException.Kind.MISSING, "Catalogue item not found."); }
    private static CatalogueException conflict(String message) { return new CatalogueException(CatalogueException.Kind.CONFLICT, message); }
    private static CatalogueException stalePhotoUpload(String message) {
        return new CatalogueException(CatalogueException.Kind.CONFLICT, message, null, "ROOM_PHOTO_UPLOAD_CHANGED");
    }
    private static void changed(int count) { if (count != 1) throw missing(); }

    @Override
    public ProviderView saveProvider(String country, Provider owner, ProviderInput input) {
        // Register the route first: an interrupted write can leave an empty route, never an unreachable catalogue.
        directory.update("INSERT INTO provider_route(provider_id,country_code) VALUES (?,?) ON CONFLICT DO NOTHING",
                owner.id(), country);
        return write(country, owner.id(), true, () -> {
            db(country).update("""
                    INSERT INTO property_provider(provider_id,provider_name,category,logo_url) VALUES (?,?,?,?)
                    ON CONFLICT(provider_id) DO UPDATE SET provider_name=EXCLUDED.provider_name,
                    category=EXCLUDED.category,logo_url=EXCLUDED.logo_url
                    """, owner.id(), owner.companyName(), input.category(), owner.logoUrl());
            return new ProviderView(owner.id(), owner.companyName(), input.category(), owner.logoUrl());
        });
    }

    @Override
    public void syncProvider(String country, Provider owner) {
        if (owner.category() == null || !java.util.Set.of("RESORT", "HOTEL", "MOTEL_HOSTEL", "HOMESTAY").contains(owner.category())) {
            int updated = db(country).update("UPDATE property_provider SET provider_name=?,logo_url=? WHERE provider_id=? AND NOT archived",
                    owner.companyName(), owner.logoUrl(), owner.id());
            if (updated == 0) throw new CatalogueException(CatalogueException.Kind.INVALID, "Complete the provider category first.");
            directory.update("INSERT INTO provider_route(provider_id,country_code) VALUES (?,?) ON CONFLICT DO NOTHING", owner.id(), country);
            return;
        }
        saveProvider(country, owner, new ProviderInput(owner.category()));
    }

    @Override
    public List<ArchivedRoom> archivedRooms(String country, String owner) {
        return db(country).query("""
                SELECT a.room_id,a.snapshot->>'room_name' name,a.snapshot->>'branch_id' branch_id,
                       b.branch_name,(a.snapshot->>'listed_quantity')::integer quantity,a.archived_at,
                       (SELECT COALESCE(image_url,image_id) FROM room_image i WHERE i.room_id=a.room_id ORDER BY display_order LIMIT 1) image_id
                FROM property_room_archive a JOIN property_branch b ON b.branch_id=a.snapshot->>'branch_id'
                WHERE b.provider_id=? ORDER BY a.archived_at DESC,a.room_id
                """, (rs, row) -> new ArchivedRoom(rs.getString("room_id"), rs.getString("name"),
                rs.getString("branch_id"), rs.getString("branch_name"), rs.getInt("quantity"),
                rs.getString("image_id") == null ? null : storedImageUrl(country, rs.getString("image_id")),
                rs.getTimestamp("archived_at").toInstant()), owner);
    }

    @Override
    public List<Branch> branches(String country, String owner) {
        return db(country).query("""
                SELECT branch_id,branch_name,address,city_code,currency FROM property_branch
                WHERE provider_id=? AND NOT archived ORDER BY branch_name,branch_id
                """, (rs, row) -> branch(rs), owner);
    }

    private Branch branch(ResultSet rs) throws SQLException {
        return new Branch(rs.getString("branch_id"), rs.getString("branch_name"), rs.getString("address"),
                rs.getString("city_code"), rs.getString("currency"));
    }

    @Override
    public Branch saveBranch(String country, String owner, String id, BranchInput input) {
        return write(country, owner, false, () -> {
            String currency = country.equals("JP") ? "JPY" : "KRW";
            String key = id == null ? id() : id;
            if (id == null) {
                db(country).update("""
                        INSERT INTO property_branch(branch_id,provider_id,branch_name,address,city_code,currency)
                        VALUES (?,?,?,?,?,?)
                        """, key, owner, input.name(), input.address(), input.cityCode(), currency);
            } else {
                String previousCity = db(country).queryForList("SELECT city_code FROM property_branch WHERE branch_id=? AND provider_id=? AND NOT archived",
                        String.class, id, owner).stream().findFirst().orElseThrow(JdbcCatalogueRepository::missing);
                changed(db(country).update("""
                        UPDATE property_branch SET branch_name=?,address=?,city_code=?
                        WHERE branch_id=? AND provider_id=? AND NOT archived
                        """, input.name(), input.address(), input.cityCode(), id, owner));
                if (!input.cityCode().equals(previousCity)) {
                    db(country).update("""
                            INSERT INTO room_policy_history(room_id,policy_id,city_code)
                            SELECT room_id,policy_id,? FROM property_room WHERE branch_id=? AND NOT archived
                            """, input.cityCode(), id);
                }
                currency = db(country).queryForObject("SELECT currency FROM property_branch WHERE branch_id=?",
                        String.class, id);
            }
            return new Branch(key, input.name(), input.address(), input.cityCode(), currency);
        });
    }

    @Override
    public void archiveBranch(String country, String owner, String id) {
        write(country, owner, false, () -> {
            branchCurrency(country, owner, id);
            archiveRooms(country, "r.branch_id=? AND NOT r.archived", id);
            changed(db(country).update("UPDATE property_branch SET archived=true WHERE branch_id=? AND provider_id=? AND NOT archived",
                    id, owner));
            return null;
        });
    }

    private String branchCurrency(String country, String owner, String id) {
        return db(country).queryForList("""
                SELECT currency FROM property_branch WHERE branch_id=? AND provider_id=? AND NOT archived
                """, String.class, id, owner).stream().findFirst().orElseThrow(JdbcCatalogueRepository::missing);
    }

    private String roomBranch(String country, String owner, String id) {
        return db(country).queryForList("""
                SELECT r.branch_id FROM property_room r JOIN property_branch b ON b.branch_id=r.branch_id
                WHERE r.room_id=? AND b.provider_id=? AND NOT b.archived AND NOT r.archived
                """, String.class, id, owner).stream().findFirst().orElseThrow(JdbcCatalogueRepository::missing);
    }

    @Override
    public List<Room> rooms(String country, String owner, String branchId) {
        branchCurrency(country, owner, branchId);
        return withDetails(country, db(country).query("""
                SELECT * FROM property_room WHERE branch_id=? AND NOT archived ORDER BY room_name,room_id
                """, (rs, row) -> room(rs), branchId));
    }

    private static Room room(ResultSet rs) throws SQLException {
        return new Room(rs.getString("room_id"), rs.getString("branch_id"), rs.getString("room_name"), rs.getString("room_type"),
                rs.getString("description"), rs.getBoolean("shared_on_partner_sites"), rs.getInt("listed_quantity"),
                rs.getInt("max_guests"), rs.getBigDecimal("nightly_amount"), rs.getString("currency"),
                List.of(), rs.getString("policy_id"), List.of());
    }

    /**
     * Adds amenities and photos once the rooms are read. Reading them row by row would hold one connection while waiting
     * for another, and a few readers at the same time would block each other.
     */
    private List<Room> withDetails(String country, List<Room> rooms) {
        if (rooms.isEmpty()) return rooms;
        Map<String, List<String>> amenities = new HashMap<>();
        Map<String, List<Image>> images = new HashMap<>();
        Object[] ids = rooms.stream().map(Room::roomId).toArray();
        String marks = String.join(",", Collections.nCopies(ids.length, "?"));
        db(country).query("SELECT room_id,amenity FROM room_amenity WHERE room_id IN (" + marks + ") ORDER BY amenity",
                (RowCallbackHandler) rs -> amenities.computeIfAbsent(rs.getString(1), room -> new ArrayList<>()).add(rs.getString(2)), ids);
        db(country).query("""
                SELECT i.room_id,i.image_id,i.image_url,i.caption,u.upload_id
                FROM room_image i LEFT JOIN room_image_upload u ON u.image_id=i.image_id
                WHERE i.room_id IN (""" + marks + ") ORDER BY i.display_order",
                (RowCallbackHandler) rs -> images.computeIfAbsent(rs.getString("room_id"), room -> new ArrayList<>())
                        .add(image(country, rs)), ids);
        return rooms.stream().map(r -> new Room(r.roomId(), r.branchId(), r.name(), r.roomType(), r.description(),
                r.sharedOnPartnerSites(), r.listedQuantity(), r.maxGuests(), r.nightlyPrice(), r.currency(),
                amenities.getOrDefault(r.roomId(), List.of()), r.policyId(), images.getOrDefault(r.roomId(), List.of()))).toList();
    }

    private Room roomById(String country, String id) {
        return withDetails(country, db(country).query("SELECT * FROM property_room WHERE room_id=?", (rs, row) -> room(rs), id))
                .stream().findFirst().orElseThrow(JdbcCatalogueRepository::missing);
    }

    @Override
    public Room room(String country, String owner, String id) {
        roomBranch(country, owner, id);
        return roomById(country, id);
    }

    @Override
    public List<InventoryDay> inventory(String country, String owner, String roomId, LocalDate from, LocalDate to) {
        roomBranch(country, owner, roomId);
        return db(country).query("""
                SELECT stay_date,available_quantity FROM room_inventory_day
                WHERE room_id=? AND stay_date BETWEEN ? AND ? ORDER BY stay_date
                """, (rs, row) -> new InventoryDay(rs.getObject(1, LocalDate.class), rs.getInt(2)), roomId, from, to);
    }

    @Override
    public void saveInventory(String country, String owner, String roomId, List<InventoryDay> days) {
        write(country, owner, false, () -> {
            roomBranch(country, owner, roomId);
            Integer capacity = db(country).queryForObject("SELECT listed_quantity FROM property_room WHERE room_id=?",
                    Integer.class, roomId);
            if (days.stream().anyMatch(d -> d.availableQuantity() > capacity))
                throw conflict("Availability exceeds the listed quantity.");
            for (InventoryDay day : days) {
                Long reserved = db(country).queryForObject("""
                        SELECT coalesce(sum(quantity),0) FROM room_allocation
                        WHERE room_id=? AND NOT released AND check_in<=? AND check_out>?
                        """,Long.class,roomId,day.date(),day.date());
                if (day.availableQuantity()<reserved) throw conflict("Availability is below reserved quantity.");
                db(country).update("""
                        INSERT INTO room_inventory_day(room_id,stay_date,available_quantity) VALUES (?,?,?)
                        ON CONFLICT (room_id,stay_date) DO UPDATE SET available_quantity=EXCLUDED.available_quantity
                        """, roomId, day.date(), day.availableQuantity());
            }
            return null;
        });
    }

    @Override
    public Room saveRoom(String country, String owner, String branchId, String id, RoomInput input) {
        return write(country, owner, false, () -> {
            String branch = id == null ? branchId : roomBranch(country, owner, id);
            String currency = branchCurrency(country, owner, branch);
            if (input.nightlyPrice().stripTrailingZeros().scale() > (currency.equals("KRW") || currency.equals("JPY") ? 0 : 2))
                throw conflict("Local prices must use whole currency units.");
            String policy = input.policyId() == null || input.policyId().isBlank() ? null : input.policyId();
            String previous = id == null ? null : db(country).queryForObject(
                    "SELECT policy_id FROM property_room WHERE room_id=?", String.class, id);
            if (policy != null && !policy.equals(previous)) {
                Integer count = db(country).queryForObject("""
                        SELECT count(*) FROM discount_policy WHERE policy_id=? AND provider_id=? AND active
                        """, Integer.class, policy, owner);
                if (count == null || count == 0) throw conflict("Policy is unavailable.");
            }
            String key = id == null ? id() : id;
            if (id == null) {
                db(country).update("INSERT INTO property_room_identity(room_id) VALUES (?)", key);
                db(country).update("""
                        INSERT INTO property_room(room_id,branch_id,room_name,room_type,description,shared_on_partner_sites,
                        listed_quantity,max_guests,nightly_amount,currency,policy_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)
                        """, key, branch, input.name(), input.roomType(), input.description(), input.sharedOnPartnerSites(),
                        input.listedQuantity(), input.maxGuests(), input.nightlyPrice(), currency, policy);
            } else {
                moveAvailability(country, id, input.listedQuantity());
                changed(db(country).update("""
                        UPDATE property_room SET room_name=?,room_type=?,description=?,shared_on_partner_sites=?,
                        listed_quantity=?,max_guests=?,nightly_amount=?,currency=?,policy_id=? WHERE room_id=? AND NOT archived
                        """, input.name(), input.roomType(), input.description(), input.sharedOnPartnerSites(),
                        input.listedQuantity(), input.maxGuests(), input.nightlyPrice(), currency, policy, id));
            }
            if (id == null || !java.util.Objects.equals(previous, policy)) {
                db(country).update("""
                        INSERT INTO room_policy_history(room_id,policy_id,city_code)
                        SELECT ?,?,city_code FROM property_branch WHERE branch_id=?
                        """, key, policy, branch);
            }
            db(country).update("DELETE FROM room_amenity WHERE room_id=?", key);
            for (String amenity : input.amenities().stream().distinct().toList()) {
                db(country).update("INSERT INTO room_amenity(room_id,amenity) VALUES (?,?)", key, amenity);
            }
            return roomById(country, key);
        });
    }

    /**
     * Coming days keep the rooms already taken when the listed quantity changes: from 10 to 8 listed, a day with 9
     * available (1 taken) gets 7. Refused when a day has more rooms taken than the new quantity.
     */
    private void moveAvailability(String country, String roomId, int listedQuantity) {
        int change = listedQuantity - db(country).queryForObject(
                "SELECT listed_quantity FROM property_room WHERE room_id=?", Integer.class, roomId);
        if (change == 0) return;
        LocalDate today = LocalDate.now(java.time.ZoneId.of(zone(country)));
        Integer lowest = db(country).queryForObject(
                "SELECT min(available_quantity) FROM room_inventory_day WHERE room_id=? AND stay_date>=?",
                Integer.class, roomId, today);
        if (lowest != null && lowest + change < 0) throw conflict("More rooms than this are already taken on a coming day.");
        Boolean overbooked = db(country).queryForObject("""
                SELECT EXISTS (
                    SELECT 1 FROM room_allocation a
                    CROSS JOIN LATERAL generate_series(GREATEST(a.check_in, ?::date),
                            a.check_out - 1, interval '1 day') AS night(day)
                    LEFT JOIN room_inventory_day inventory
                      ON inventory.room_id = a.room_id AND inventory.stay_date = night.day::date
                    WHERE a.room_id = ? AND NOT a.released
                    GROUP BY night.day, inventory.available_quantity
                    HAVING sum(a.quantity) > COALESCE(inventory.available_quantity + ?, ?)
                )
                """, Boolean.class, today, roomId, change, listedQuantity);
        if (Boolean.TRUE.equals(overbooked)) throw conflict("Room quantity is below existing reservations.");
        db(country).update("UPDATE room_inventory_day SET available_quantity=available_quantity+? WHERE room_id=? AND stay_date>=?",
                change, roomId, today);
    }

    @Override
    public void archiveRoom(String country, String owner, String id) {
        write(country, owner, false, () -> {
            roomBranch(country, owner, id);
            archiveRooms(country, "r.room_id=? AND NOT r.archived", id);
            return null;
        });
    }

    private void archiveRooms(String country, String condition, String id) {
        db(country).update("""
                INSERT INTO property_room_archive(room_id,snapshot)
                SELECT r.room_id,to_jsonb(r) FROM property_room r WHERE
                """ + condition, id);
        db(country).update("DELETE FROM property_room r WHERE " + condition, id);
    }

    private void changeRoomPolicy(String country, String room, String policy) {
        var db = db(country);
        changed(db.update("UPDATE property_room SET policy_id=? WHERE room_id=?", policy, room));
        db.update("""
                INSERT INTO room_policy_history(room_id,policy_id,city_code)
                SELECT r.room_id,r.policy_id,b.city_code FROM property_room r
                JOIN property_branch b ON b.branch_id=r.branch_id WHERE r.room_id=?
                """, room);
    }

    @Override
    public List<Policy> policies(String country, String owner) {
        return db(country).query("SELECT * FROM discount_policy WHERE provider_id=? ORDER BY package_name,policy_id",
                (rs, row) -> policy(rs), owner);
    }

    private Policy policy(ResultSet rs) throws SQLException {
        return new Policy(rs.getString("policy_id"), rs.getString("package_name"), rs.getString("description"),
                rs.getBigDecimal("percentage"), rs.getObject("starts_on", LocalDate.class),
                rs.getObject("ends_on", LocalDate.class), rs.getBoolean("active"),
                rs.getTimestamp("created_at").toInstant(), rs.getTimestamp("ended_at") == null ? null : rs.getTimestamp("ended_at").toInstant(), rs.getLong("revision"));
    }

    @Override
    public Policy savePolicy(String country, String owner, String id, PolicyInput input) {
        return write(country, owner, false, () -> {
            checkPolicy(country, owner, id, input);
            String key = id == null ? id() : id;
            if (id == null) {
                db(country).update("""
                        INSERT INTO discount_policy(policy_id,provider_id,package_name,description,percentage,starts_on,ends_on,active,ended_at)
                        VALUES (?,?,?,?,?,?,?,?,CASE WHEN ? THEN NULL ELSE now() END)
                        """, key, owner, input.packageName(), input.description(), input.discountPercentage(),
                        input.startsOn(), input.endsOn(), input.active(), input.active());
            } else {
                changed(db(country).update("""
                        UPDATE discount_policy SET package_name=?,description=?,percentage=?,starts_on=?,ends_on=?,active=?,
                        ended_at=CASE WHEN ? THEN NULL ELSE COALESCE(ended_at,clock_timestamp()) END,
                        revision=revision+1
                        WHERE policy_id=? AND provider_id=? AND active
                        """, input.packageName(), input.description(), input.discountPercentage(), input.startsOn(),
                        input.endsOn(), input.active(), input.active(), id, owner));
            }
            db(country).update("""
                    INSERT INTO discount_policy_revision(policy_id,revision,provider_id,package_name,description,percentage,starts_on,ends_on,active,effective_at)
                    SELECT policy_id,revision,provider_id,package_name,description,percentage,starts_on,ends_on,active,clock_timestamp()
                    FROM discount_policy WHERE policy_id=? ON CONFLICT DO NOTHING
                    """, key);
            return db(country).queryForObject("SELECT * FROM discount_policy WHERE policy_id=?",
                    (rs, row) -> policy(rs), key);
        });
    }

    /**
     * A package that has ended stays ended, and two running packages of a provider can't share a name. The provider row
     * is locked by write(), so two saves at the same time can't both pass.
     */
    private void checkPolicy(String country, String owner, String id, PolicyInput input) {
        List<Policy> running = running(country, owner);
        Policy current = id == null ? null : runningPolicy(country, owner, id);
        // Packages that already share a name can still be ended or changed.
        if (!input.active() || current != null && sameName(current, input)) return;
        if (running.stream().anyMatch(p -> sameName(p, input))) throw new CatalogueException(
                CatalogueException.Kind.CONFLICT, "Another package has this name.", "packageName");
    }

    private List<Policy> running(String country, String owner) {
        return db(country).query("""
                SELECT * FROM discount_policy WHERE provider_id=? AND active
                AND (ends_on IS NULL OR ends_on >= (CURRENT_TIMESTAMP AT TIME ZONE ?)::date)
                """, (rs, row) -> policy(rs), owner, zone(country));
    }

    private Policy runningPolicy(String country, String owner, String id) {
        return running(country, owner).stream().filter(p -> p.policyId().equals(id)).findFirst().orElseThrow(() -> {
            boolean ended = policies(country, owner).stream().anyMatch(p -> p.policyId().equals(id));
            return ended ? conflict("This discount package has ended.") : missing();
        });
    }

    /** These rooms use the package and no others; a room leaves the package it had. Either every room changes or none. */
    @Override
    public void savePolicyRooms(String country, String owner, String policy, List<String> roomIds) {
        write(country, owner, false, () -> {
            var db = db(country);
            runningPolicy(country, owner, policy);
            for (String room : roomIds) roomBranch(country, owner, room);
            var selected = java.util.Set.copyOf(roomIds);
            var current = java.util.Set.copyOf(db.queryForList("""
                    SELECT r.room_id FROM property_room r JOIN property_branch b ON b.branch_id=r.branch_id
                    WHERE b.provider_id=? AND NOT b.archived AND NOT r.archived AND r.policy_id=?
                    """, String.class, owner, policy));
            for (String room : current) if (!selected.contains(room)) changeRoomPolicy(country, room, null);
            for (String room : selected) if (!current.contains(room)) changeRoomPolicy(country, room, policy);
            return null;
        });
    }

    private static boolean sameName(Policy policy, PolicyInput input) {
        return policy.packageName().strip().equalsIgnoreCase(input.packageName().strip());
    }

    @Override
    public java.util.Optional<RoomPolicy> roomPolicy(String country, String roomId, java.time.Instant at) {
        return shards.get(country).transaction().execute(status -> {
            db(country).queryForList("""
                    SELECT p.provider_id FROM property_provider p JOIN property_branch b ON b.provider_id=p.provider_id
                    JOIN property_room r ON r.branch_id=b.branch_id WHERE r.room_id=? FOR SHARE OF p
                    """, String.class, roomId);
            return db(country).query("""
                SELECT r.room_id,COALESCE(h.city_code,b.city_code) city_code,p.provider_id,h.policy_id,d.revision,d.package_name,
                       d.percentage,d.starts_on,d.ends_on,d.active,r.nightly_amount,r.currency
                FROM property_room r
                JOIN property_branch b ON b.branch_id=r.branch_id
                JOIN property_provider p ON p.provider_id=b.provider_id
                LEFT JOIN LATERAL (
                    SELECT policy_id,city_code FROM room_policy_history WHERE room_id=r.room_id AND effective_at<=?
                    ORDER BY effective_at DESC,history_id DESC LIMIT 1
                ) h ON true
                LEFT JOIN LATERAL (
                    SELECT * FROM discount_policy_revision WHERE policy_id=h.policy_id AND effective_at<=?
                    ORDER BY revision DESC LIMIT 1
                ) d ON true
                WHERE r.room_id=? AND NOT r.archived AND NOT b.archived AND NOT p.archived
                """, (rs, row) -> new RoomPolicy(rs.getString("room_id"), rs.getString("provider_id"),
                rs.getString("city_code"), rs.getString("policy_id"), (Long) rs.getObject("revision"),
                rs.getString("package_name"), rs.getBigDecimal("percentage"),
                rs.getObject("starts_on", LocalDate.class), rs.getObject("ends_on", LocalDate.class),
                rs.getBoolean("active"), null, rs.getBigDecimal("nightly_amount"), rs.getString("currency")), java.sql.Timestamp.from(at), java.sql.Timestamp.from(at), roomId)
                .stream().findFirst();
        });
    }

    @Override
    public java.util.Optional<HistoricalPolicy> historicalPolicy(String country, String roomId, java.time.Instant at) {
        return shards.get(country).transaction().execute(status -> {
            db(country).queryForList("""
                    SELECT p.provider_id FROM property_provider p JOIN discount_policy d ON d.provider_id=p.provider_id
                    JOIN room_policy_history h ON h.policy_id=d.policy_id WHERE h.room_id=? FOR SHARE OF p
                    """, String.class, roomId);
            return db(country).query("""
                    SELECT h.city_code,d.policy_id,d.revision,d.provider_id,d.percentage,d.starts_on,d.ends_on,d.active
                    FROM (
                        SELECT * FROM room_policy_history WHERE room_id=? AND effective_at<=?
                        ORDER BY effective_at DESC,history_id DESC LIMIT 1
                    ) h
                    JOIN LATERAL (
                        SELECT * FROM discount_policy_revision WHERE policy_id=h.policy_id AND effective_at<=?
                        ORDER BY revision DESC LIMIT 1
                    ) d ON true
                    WHERE NOT EXISTS (SELECT 1 FROM property_room_archive a WHERE a.room_id=? AND a.archived_at<=?)
                    """, (rs, row) -> new HistoricalPolicy(rs.getString("policy_id"), rs.getLong("revision"),
                    rs.getString("provider_id"), rs.getString("city_code"), rs.getBigDecimal("percentage"),
                    rs.getObject("starts_on", LocalDate.class), rs.getObject("ends_on", LocalDate.class),
                    rs.getBoolean("active"), null), roomId, java.sql.Timestamp.from(at), java.sql.Timestamp.from(at),
                    roomId, java.sql.Timestamp.from(at)).stream().findFirst();
        });
    }

    private String imageUrl(String country, String id) {
        return publicUrl + "/api/catalogue-media/" + country + "/" + id;
    }

    private String storedImageUrl(String country, String value) {
        return value.startsWith("http://") || value.startsWith("https://") ? value : imageUrl(country, value);
    }

    private List<Image> images(String country, String roomId) {
        return db(country).query("""
                SELECT i.image_id,i.image_url,i.caption,u.upload_id
                FROM room_image i LEFT JOIN room_image_upload u ON u.image_id=i.image_id
                WHERE i.room_id=? ORDER BY i.display_order
                """, (rs, row) -> image(country, rs), roomId);
    }

    private Image image(String country, ResultSet rs) throws SQLException {
        return new Image(rs.getString("image_id"),
                rs.getString("image_url") == null ? imageUrl(country, rs.getString("image_id")) : rs.getString("image_url"),
                rs.getString("caption"), rs.getObject("upload_id", UUID.class));
    }

    @Override
    public Image addImage(String country, String owner, String roomId, ImageUpload upload) {
        return write(country, owner, false, () -> {
            roomBranch(country, owner, roomId);
            if (upload.uploadId() != null) {
                var existing = replayImage(country, roomId, upload);
                if (existing != null) return existing;
            }

            String key = id();
            if (upload.replacesImageId() == null) {
                Integer count = db(country).queryForObject(
                        "SELECT count(*) FROM room_image WHERE room_id=?", Integer.class, roomId);
                if (count >= MAX_ROOM_IMAGES) throw stalePhotoUpload("A room can have at most 10 photos.");
                db(country).update("""
                        INSERT INTO room_image(room_id,display_order,image_id,caption,content,content_type)
                        SELECT ?,COALESCE(MAX(display_order),-1)+1,?,?,?,? FROM room_image WHERE room_id=?
                        """, roomId, key, upload.caption(), upload.content(), upload.contentType(), roomId);
            } else {
                int replaced = db(country).update("""
                        UPDATE room_image SET image_id=?,image_url=NULL,caption=?,content=?,content_type=?
                        WHERE room_id=? AND image_id=?
                        """, key, upload.caption(), upload.content(), upload.contentType(), roomId, upload.replacesImageId());
                if (replaced != 1) throw stalePhotoUpload("The photo to replace is no longer in this room.");
            }
            if (upload.uploadId() != null) {
                db(country).update("""
                        INSERT INTO room_image_upload(room_id,upload_id,image_id,replaces_image_id) VALUES (?,?,?,?)
                        """, roomId, upload.uploadId(), key, upload.replacesImageId());
            }
            return new Image(key, imageUrl(country, key), upload.caption(), upload.uploadId());
        });
    }

    private Image replayImage(String country, String roomId, ImageUpload upload) {
        return db(country).query("""
                SELECT i.image_id,i.image_url,i.caption,i.content,i.content_type,u.upload_id,u.replaces_image_id
                FROM room_image_upload u LEFT JOIN room_image i ON i.image_id=u.image_id
                WHERE u.room_id=? AND u.upload_id=?
                """, (rs, row) -> {
                    if (rs.getString("image_id") == null)
                        throw stalePhotoUpload("This upload already completed, but the photo was removed.");
                    if (!Objects.equals(rs.getString("replaces_image_id"), upload.replacesImageId())
                            || !Objects.equals(rs.getString("content_type"), upload.contentType())
                            || !Arrays.equals(rs.getBytes("content"), upload.content()))
                        throw conflict("This upload ID already belongs to a different photo.");
                    return image(country, rs);
                }, roomId, upload.uploadId()).stream().findFirst().orElse(null);
    }

    @Override
    public List<Image> orderImages(String country, String owner, String roomId, List<ImageOrder> order) {
        return write(country, owner, false, () -> {
            roomBranch(country, owner, roomId);
            var existing = images(country, roomId);
            if (order.size() != existing.size() || order.stream().map(ImageOrder::imageId).distinct().count() != order.size()
                    || !existing.stream().map(Image::imageId).toList().containsAll(order.stream().map(ImageOrder::imageId).toList()))
                throw conflict("Provide every current image once.");
            db(country).update("UPDATE room_image SET display_order=-display_order-1 WHERE room_id=?", roomId);
            for (int i = 0; i < order.size(); i++) {
                ImageOrder image = order.get(i);
                changed(db(country).update("UPDATE room_image SET display_order=?,caption=? WHERE room_id=? AND image_id=?",
                        i, image.caption(), roomId, image.imageId()));
            }
            return images(country, roomId);
        });
    }

    @Override
    public void removeImage(String country, String owner, String roomId, String imageId) {
        write(country, owner, false, () -> {
            roomBranch(country, owner, roomId);
            changed(db(country).update("DELETE FROM room_image WHERE room_id=? AND image_id=?", roomId, imageId));
            return null;
        });
    }

    @Override
    public Media media(String country, String imageId) {
        return db(country).query("""
                SELECT content,content_type FROM room_image WHERE image_id=? AND content IS NOT NULL
                """, (rs, row) -> new Media(rs.getBytes(1), rs.getString(2)), imageId)
                .stream().findFirst().orElseThrow(JdbcCatalogueRepository::missing);
    }
}
