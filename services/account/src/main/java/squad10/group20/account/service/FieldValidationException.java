package squad10.group20.account.service;

public class FieldValidationException extends RuntimeException {
	private final String field;

	public FieldValidationException(String field) {
		this.field = field;
	}

	public String getField() {
		return field;
	}
}
