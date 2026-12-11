package squad10.group20.account.service;

public class CircuitOpenException extends RuntimeException {
	public CircuitOpenException(String message) {
		super(message);
	}
}
