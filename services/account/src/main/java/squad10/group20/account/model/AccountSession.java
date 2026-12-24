package squad10.group20.account.model;

public record AccountSession(
		String providerId,
		String role,
		String profileEmail,
		String authProvider,
		String identitySubject,
		String identityEmail,
		String identityName) {
}
