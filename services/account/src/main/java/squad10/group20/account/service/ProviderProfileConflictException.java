package squad10.group20.account.service;

public class ProviderProfileConflictException extends RuntimeException {
	private final String field;

	public ProviderProfileConflictException(String field) {
		super("Provider profile conflicts with an existing account");
		this.field = field;
	}

	public String getField() {
		return field;
	}
}
