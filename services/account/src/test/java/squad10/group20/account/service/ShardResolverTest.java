package squad10.group20.account.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import java.util.List;

import org.junit.jupiter.api.Test;

class ShardResolverTest {
	@Test
	void usesExplicitCountryPlacementAndDefaultShard() {
		ShardResolver resolver = new ShardResolver(List.of("shard-1", "shard-0"));

		assertEquals("shard-0", resolver.resolve("jp"));
		assertEquals("shard-1", resolver.resolve("KR"));
		assertEquals("shard-0", resolver.resolve("US"));
	}

	@Test
	void rejectsUnknownCountryCodes() {
		ShardResolver resolver = new ShardResolver(List.of("shard-0", "shard-1"));

		assertThrows(IllegalArgumentException.class, () -> resolver.resolve("ZZ"));
	}

	@Test
	void requiresConfiguredShardsForExplicitPlacements() {
		assertThrows(IllegalStateException.class, () -> new ShardResolver(List.of("shard-0")));
	}
}
