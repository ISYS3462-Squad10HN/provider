package squad10.group20.account.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;

import org.junit.jupiter.api.Test;

class ShardResolverTest {
	@Test
	void routesValidCountryDeterministicallyAcrossSortedShardIds() {
		ShardResolver resolver = new ShardResolver(List.of("shard-1", "shard-0"));

		assertEquals(resolver.resolve("jp"), resolver.resolve("JP"));
		assertTrue(List.of("shard-0", "shard-1").contains(resolver.resolve("JP")));
	}

	@Test
	void rejectsUnknownCountryCodes() {
		ShardResolver resolver = new ShardResolver(List.of("shard-0"));

		assertThrows(IllegalArgumentException.class, () -> resolver.resolve("ZZ"));
	}
}
