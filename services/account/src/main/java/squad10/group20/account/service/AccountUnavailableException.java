package squad10.group20.account.service;

public class AccountUnavailableException extends RuntimeException {
	public AccountUnavailableException(String message) {
		super(message);
	}

	public AccountUnavailableException(String message, Throwable cause) {
		super(message, cause);
	}
}
