package squad10.group20.account.service;

import squad10.group20.account.repository.AccountDataSourceRegistry;

import java.util.List;
import java.util.Locale;
import java.util.Set;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

@Component
public class ShardResolver {
	private static final Set<String> COUNTRIES = Set.of(Locale.getISOCountries());
	private final List<String> shardIds;

	@Autowired
	public ShardResolver(AccountDataSourceRegistry databases) {
		this(databases.shards().keySet().stream().toList());
	}

	ShardResolver(List<String> configuredShardIds) {
		this.shardIds = configuredShardIds.stream().sorted().toList();
		if (shardIds.isEmpty()) {
			throw new IllegalStateException("At least one account shard must be configured");
		}
	}

	public String resolve(String countryCode) {
		String normalized = countryCode == null ? "" : countryCode.trim().toUpperCase(Locale.ROOT);
		if (!COUNTRIES.contains(normalized)) {
			throw new IllegalArgumentException("Country must be a valid ISO 3166-1 alpha-2 code");
		}
		// shortcut: modulo remaps countries when shard count changes; use a versioned placement map before resizing.
		return shardIds.get(Math.floorMod(normalized.hashCode(), shardIds.size()));
	}
}
