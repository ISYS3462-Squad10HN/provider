package squad10.group20.account.model;

public record ProviderProfile(
		String id,
		String email,
		String companyName,
		String phone,
		String countryCode,
		String address,
		String role,
		String category,
		String logoUrl,
		String authMethod) {
}
