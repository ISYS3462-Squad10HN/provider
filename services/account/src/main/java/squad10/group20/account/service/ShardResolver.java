package squad10.group20.account.service;

import squad10.group20.account.repository.AccountDataSourceRegistry;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

@Component
public class ShardResolver {
	private static final Set<String> COUNTRIES = Set.of(Locale.getISOCountries());
	private static final Map<String, String> COUNTRY_SHARDS = Map.of(
			"JP", "shard-0",
			"KR", "shard-1");
	private static final String DEFAULT_SHARD = "shard-0";
	private final Set<String> shardIds;

	@Autowired
	public ShardResolver(AccountDataSourceRegistry databases) {
		this(databases.shards().keySet().stream().toList());
	}

	ShardResolver(List<String> configuredShardIds) {
		this.shardIds = Set.copyOf(configuredShardIds);
		if (shardIds.isEmpty()) {
			throw new IllegalStateException("At least one account shard must be configured");
		}
		if (!shardIds.contains(DEFAULT_SHARD)
				|| !shardIds.containsAll(COUNTRY_SHARDS.values())) {
			throw new IllegalStateException("Configure shard-0 and shard-1 for the JP/KR placement map");
		}
	}

	public String resolve(String countryCode) {
		String normalized = countryCode == null ? "" : countryCode.trim().toUpperCase(Locale.ROOT);
		if (!COUNTRIES.contains(normalized)) {
			throw new IllegalArgumentException("Country must be a valid ISO 3166-1 alpha-2 code");
		}
		return COUNTRY_SHARDS.getOrDefault(normalized, DEFAULT_SHARD);
	}
}
