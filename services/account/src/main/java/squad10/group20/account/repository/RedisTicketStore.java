package squad10.group20.account.repository;

import squad10.group20.account.config.AccountProperties;
import squad10.group20.account.model.SsoIdentity;
import squad10.group20.account.model.SsoTicket;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;

import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

@Component
public class RedisTicketStore implements SsoTicketRepository {
	private static final String PREFIX = "account:sso-ticket:";
	private static final SecureRandom RANDOM = new SecureRandom();

	private final StringRedisTemplate redis;
	private final Duration ttl;

	public RedisTicketStore(StringRedisTemplate redis, AccountProperties properties) {
		this.redis = redis;
		this.ttl = properties.getSsoTicketTtl();
		if (ttl.isNegative() || ttl.isZero()) {
			throw new IllegalStateException("SSO ticket TTL must be positive");
		}
	}

	@Override
	public String put(SsoTicket ticket) {
		byte[] random = new byte[32];
		RANDOM.nextBytes(random);
		String token = Base64.getUrlEncoder().withoutPadding().encodeToString(random);
		String value = String.join(".",
				encode(ticket.type()),
				encode(ticket.identity().provider()),
				encode(ticket.identity().subject()),
				encode(ticket.identity().email()),
				encode(ticket.identity().name()),
				encode(ticket.providerId()));
		redis.opsForValue().set(key(token), value, ttl);
		return token;
	}

	@Override
	public Optional<SsoTicket> get(String token) {
		String value = redis.opsForValue().get(key(token));
		return Optional.ofNullable(value).map(RedisTicketStore::decode);
	}

	@Override
	public Optional<SsoTicket> consume(String token) {
		String value = redis.opsForValue().getAndDelete(key(token));
		return Optional.ofNullable(value).map(RedisTicketStore::decode);
	}

	private static SsoTicket decode(String encoded) {
		String[] fields = encoded.split("\\.", -1);
		if (fields.length != 6) {
			throw new IllegalStateException("Invalid SSO ticket stored in Redis");
		}
		SsoIdentity identity = new SsoIdentity(
				decodeField(fields[1]),
				decodeField(fields[2]),
				decodeField(fields[3]),
				decodeField(fields[4]));
		return new SsoTicket(decodeField(fields[0]), identity, decodeField(fields[5]));
	}

	private static String encode(String value) {
		return value == null
				? "-"
				: Base64.getUrlEncoder().withoutPadding().encodeToString(value.getBytes(StandardCharsets.UTF_8));
	}

	private static String decodeField(String value) {
		return value.equals("-")
				? null
				: new String(Base64.getUrlDecoder().decode(value), StandardCharsets.UTF_8);
	}

	private static String key(String token) {
		try {
			byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
			return PREFIX + HexFormat.of().formatHex(digest);
		} catch (NoSuchAlgorithmException exception) {
			throw new IllegalStateException("SHA-256 is required by the Java runtime", exception);
		}
	}
}
