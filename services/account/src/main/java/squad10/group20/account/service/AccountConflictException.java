package squad10.group20.account.service;

public class AccountConflictException extends RuntimeException {
	private final String field;

	public AccountConflictException(String message) {
		this(message, null);
	}

	public AccountConflictException(String message, String field) {
		super(message);
		this.field = field;
	}

	public String getField() {
		return field;
	}
}
