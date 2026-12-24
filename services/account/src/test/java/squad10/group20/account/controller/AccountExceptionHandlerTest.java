package squad10.group20.account.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.validation.BeanPropertyBindingResult;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;

import squad10.group20.account.service.AccountLockedException;
import squad10.group20.account.service.AccountConflictException;
import squad10.group20.account.service.ProviderProfileConflictException;
import squad10.group20.account.service.InvalidCredentialsException;
import squad10.group20.account.service.CountryChangeCooldownException;

class AccountExceptionHandlerTest {
	private final AccountExceptionHandler handler = new AccountExceptionHandler();

	@Test
	void lockedAndInvalidCredentialsReturnIdenticalUnauthorizedProblem() throws NoSuchMethodException {
		ExceptionHandler mapping = AccountExceptionHandler.class.getMethod("invalidCredentials")
				.getAnnotation(ExceptionHandler.class);
		var response = handler.invalidCredentials();

		assertTrue(List.of(mapping.value()).containsAll(List.of(
				InvalidCredentialsException.class, AccountLockedException.class)));
		assertEquals(HttpStatus.UNAUTHORIZED, response.getStatusCode());
		assertEquals("Invalid credentials", response.getBody().getDetail());
	}

	@Test
	void validationResponseNamesFieldsWithoutEchoingSubmittedValues() {
		BeanPropertyBindingResult result = new BeanPropertyBindingResult(new Object(), "request");
		result.addError(new FieldError("request", "email", "Sensitive submitted value"));
		MethodArgumentNotValidException exception = new MethodArgumentNotValidException(null, result);

		ProblemDetail response = handler.validation(exception).getBody();

		assertEquals(List.of(Map.of("field", "email", "message", "Invalid value")),
				response.getProperties().get("errors"));
		assertEquals("Invalid request", response.getDetail());
	}

	@Test
	void duplicateRegistrationConflictIdentifiesOnlyTheConflictingField() {
		var response = handler.conflict(new AccountConflictException("Email already exists", "email"));

		assertEquals(HttpStatus.CONFLICT, response.getStatusCode());
		assertEquals("Registration could not be completed", response.getBody().getDetail());
		assertEquals(List.of(Map.of("field", "email", "message", "Already in use")),
				response.getBody().getProperties().get("errors"));
	}

	@Test
	void duplicateProfileFieldReturnsProfileSpecificConflict() {
		var response = handler.profileConflict(new ProviderProfileConflictException("phone"));

		assertEquals(HttpStatus.CONFLICT, response.getStatusCode());
		assertEquals("Profile could not be updated", response.getBody().getDetail());
		assertEquals(List.of(Map.of("field", "phone", "message", "Already in use")),
				response.getBody().getProperties().get("errors"));
	}

	@Test
	void countryCooldownReturnsConflictWithCodeAndNextAllowedDate() {
		java.time.Instant nextAllowedAt = java.time.Instant.parse("2027-01-15T12:00:00Z");

		var response = handler.countryChangeCooldown(new CountryChangeCooldownException(nextAllowedAt));

		assertEquals(HttpStatus.CONFLICT, response.getStatusCode());
		assertEquals("COUNTRY_CHANGE_COOLDOWN", response.getBody().getProperties().get("code"));
		assertEquals(nextAllowedAt, response.getBody().getProperties().get("nextAllowedAt"));
	}
}
