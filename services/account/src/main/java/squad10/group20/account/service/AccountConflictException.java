package squad10.group20.account.service;

public class AccountConflictException extends RuntimeException {
	public AccountConflictException(String message) {
		super(message);
	}
}
