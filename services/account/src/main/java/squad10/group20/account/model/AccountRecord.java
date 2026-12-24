package squad10.group20.account.model;

import java.time.Instant;

public record AccountRecord(
		String providerId,
		String email,
		String phone,
		String countryCode,
		String companyName,
		String address,
		String role,
		String authMethod,
		String passwordHash,
		String ssoProvider,
		String ssoSubject,
		String ssoEmail,
		String ssoDisplayName,
		String category,
		String logoVersion,
		Instant createdAt) {
}
