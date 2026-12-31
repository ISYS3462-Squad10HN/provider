package squad10.group20.providerproperty.repository;

import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.IntStream;
import squad10.group20.providerproperty.dto.PropertyMessages.Photo;
import javax.sql.DataSource;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import squad10.group20.providerproperty.dto.PropertyMessages.DiscountPolicy;
import squad10.group20.providerproperty.dto.PropertyMessages.Listing;
import squad10.group20.providerproperty.dto.PropertyMessages.Market;

@Repository
public class JdbcPropertyRepository implements PropertyRepository {
    private final String publicUrl;
    private final JdbcTemplate directory;
    private final Map<String, JdbcTemplate> shards;

    public JdbcPropertyRepository(@Qualifier("directoryDataSource") DataSource directory,
            @Qualifier("jpDataSource") DataSource jp, @Qualifier("krDataSource") DataSource kr, @Value("${property.public-url}") String publicUrl) {
        this.publicUrl = publicUrl.replaceAll("/+$", "");
        this.directory = new JdbcTemplate(directory);
        this.shards = Map.of("JP", new JdbcTemplate(jp), "KR", new JdbcTemplate(kr));
    }

    @Override
    public boolean bindRequest(String operation, String key, String hash) {
        directory.update("INSERT INTO request_binding(operation, idempotency_key, payload_hash) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
                operation, key, hash);
        String existing = directory.queryForObject(
                "SELECT payload_hash FROM request_binding WHERE operation=? AND idempotency_key=?",
                String.class, operation, key);
        return hash.equals(existing);
    }

    @Override
    public Optional<Market> market(String country, String cityCode) {
        if (!shards.containsKey(country)) return Optional.empty();
        return directory.query("SELECT country_code, city_code, name, time_zone FROM market WHERE country_code=? AND city_code=?",
                (rs, row) -> new Market(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4)),
                country, cityCode).stream().findFirst();
    }

    @Override
    public Map<String, Integer> keywordScores(String country, String cityCode, String term) {
        var scores = new java.util.HashMap<String, Integer>();
        shards.get(country).query("""
                WITH terms AS (
                    SELECT unnest(tsvector_to_array(to_tsvector('simple', CAST(? AS text)))) AS word
                ), documents AS (
                    SELECT r.room_id, to_tsvector('simple', replace(concat_ws(' ', p.provider_name,
                        p.category, b.address, r.room_name, r.room_type, r.description,
                        (SELECT string_agg(a.amenity, ' ') FROM room_amenity a WHERE a.room_id=r.room_id)),
                        '_', ' ')) AS document
                    FROM property_room r JOIN property_branch b ON r.branch_id=b.branch_id
                    JOIN property_provider p ON b.provider_id=p.provider_id
                    WHERE b.city_code=? AND NOT r.archived AND NOT b.archived AND NOT p.archived
                )
                SELECT room_id, count(*) AS score FROM documents JOIN terms
                    ON document @@ plainto_tsquery('simple', word) GROUP BY room_id
                """, (org.springframework.jdbc.core.RowCallbackHandler) row -> {
                    scores.put(row.getString("room_id"), row.getInt("score"));
                }, term.replace('_', ' '), cityCode);
        return scores;
    }

    @Override
    public List<Market> markets(String country) {
        return directory.query("SELECT country_code, city_code, name, time_zone FROM market WHERE country_code=? ORDER BY name,city_code",
                (rs, row) -> new Market(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4)), country);
    }

    @Override
    public List<String> countriesForProvider(String providerId) {
        return directory.queryForList("SELECT country_code FROM provider_route WHERE provider_id=? ORDER BY country_code",
                String.class, providerId);
    }

    @Override
    public List<Listing> listings(String country, String cityCode, String providerId, String roomId,
                                  LocalDate checkIn, LocalDate checkOut) {
        JdbcTemplate shard = shards.get(country);
        if (shard == null) throw new IllegalArgumentException("Unsupported property shard");
        String sql = """
                SELECT p.provider_id, p.provider_name, p.category, p.logo_url, b.branch_id, b.address,
                       b.city_code, r.room_id, r.room_name, r.room_type, r.listed_quantity, r.max_guests,
                       r.nightly_amount, r.currency, d.policy_id, d.package_name, d.percentage,d.starts_on,d.ends_on,d.revision,
                       inv.quantity,
                       ARRAY(SELECT a.amenity FROM room_amenity a WHERE a.room_id=r.room_id ORDER BY a.amenity) amenities,
                       ARRAY(SELECT COALESCE(i.image_url,i.image_id) FROM room_image i WHERE i.room_id=r.room_id ORDER BY i.display_order, i.image_id) images,
                       ARRAY(SELECT COALESCE(i.caption,'') FROM room_image i WHERE i.room_id=r.room_id ORDER BY i.display_order, i.image_id) captions
                FROM property_room r
                JOIN property_branch b ON b.branch_id=r.branch_id
                JOIN property_provider p ON p.provider_id=b.provider_id
                LEFT JOIN discount_policy d ON d.policy_id=r.policy_id AND d.provider_id=p.provider_id AND d.active
                LEFT JOIN LATERAL (
                    SELECT min(coalesce(daily.available_quantity,r.listed_quantity) - coalesce(holds.quantity,0)) AS quantity
                    FROM generate_series(CAST(? AS date), CAST(? AS date)-1, interval '1 day') AS night(day)
                    LEFT JOIN room_inventory_day daily ON daily.room_id=r.room_id AND daily.stay_date=night.day::date
                    LEFT JOIN LATERAL (
                        SELECT sum(a.quantity) AS quantity FROM room_allocation a
                        WHERE a.room_id=r.room_id AND NOT a.released AND a.check_in<=night.day::date AND a.check_out>night.day::date
                    ) holds ON true
                ) inv ON true
                WHERE NOT r.archived AND NOT b.archived AND NOT p.archived
                """;
        var zones = new java.util.HashMap<String, String>();
        directory.query("SELECT city_code,time_zone FROM market WHERE country_code=?",
                rs -> { zones.put(rs.getString(1), rs.getString(2)); }, country);
        if (cityCode != null) sql += " AND b.city_code=?";
        if (providerId != null) sql += " AND p.provider_id=?";
        if (roomId != null) sql += " AND r.room_id=?";
        var args = new java.util.ArrayList<Object>();
        args.add(checkIn == null ? null : java.sql.Date.valueOf(checkIn));
        args.add(checkOut == null ? null : java.sql.Date.valueOf(checkOut));
        if (cityCode != null) args.add(cityCode);
        if (providerId != null) args.add(providerId);
        if (roomId != null) args.add(roomId);
        long nights = checkIn == null ? 0 : java.time.temporal.ChronoUnit.DAYS.between(checkIn, checkOut);
        return shard.query(sql, (rs, row) -> listing(rs, nights, country, zones.get(rs.getString("city_code"))), args.toArray());
    }

    private Listing listing(ResultSet rs, long nights, String country, String zone) throws SQLException {
        int listed = rs.getInt("listed_quantity");
        int available = nights == 0 ? listed : Math.max(0, rs.getInt("quantity"));
        String policyId = rs.getString("policy_id");
        var today = zone == null ? null : LocalDate.now(java.time.ZoneId.of(zone));
        var start = rs.getObject("starts_on", LocalDate.class);
        var end = rs.getObject("ends_on", LocalDate.class);
        DiscountPolicy policy = policyId == null || today == null || start != null && today.isBefore(start)
                || end != null && today.isAfter(end) ? null : new DiscountPolicy(policyId, rs.getString("package_name"),
                rs.getBigDecimal("percentage"), "PREMIUM", rs.getLong("revision"), start, end, zone);
        var urls = strings(rs.getArray("images"));
        var captions = strings(rs.getArray("captions"));
        var photos = IntStream.range(0, urls.size()).mapToObj(index -> {
            String url = urls.get(index);
            if (!url.startsWith("http://") && !url.startsWith("https://"))
                url = publicUrl + "/api/catalogue-media/" + country + "/" + url;
            return new Photo(url, captions.get(index));
        }).toList();
        return new Listing(rs.getString("provider_id"), rs.getString("provider_name"), rs.getString("category"),
                rs.getString("logo_url"), rs.getString("branch_id"), rs.getString("address"), rs.getString("city_code"),
                rs.getString("room_id"), rs.getString("room_name"), rs.getString("room_type"), listed, available,
                rs.getInt("max_guests"), rs.getBigDecimal("nightly_amount"), rs.getString("currency"), strings(rs.getArray("amenities")),
                photos, policy);
    }

    private List<String> strings(Array array) throws SQLException {
        try {
            return Arrays.asList((String[]) array.getArray());
        } finally {
            array.free();
        }
    }
}
