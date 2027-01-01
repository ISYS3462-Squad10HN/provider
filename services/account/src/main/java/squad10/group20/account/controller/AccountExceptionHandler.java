package squad10.group20.account.controller;

import squad10.group20.account.service.AccountConflictException;
import squad10.group20.account.service.AccountUnavailableException;
import squad10.group20.account.service.ActivationLinkGoneException;
import squad10.group20.account.service.CircuitOpenException;
import squad10.group20.account.service.InvalidCredentialsException;
import squad10.group20.account.service.AccountLockedException;
import squad10.group20.account.service.FieldValidationException;
import squad10.group20.account.service.CountryChangeCooldownException;
import squad10.group20.account.service.ProviderProfileConflictException;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.dao.TransientDataAccessResourceException;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.mail.MailException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.jdbc.CannotGetJdbcConnectionException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.transaction.TransactionException;

import java.util.Comparator;
import java.util.List;
import java.util.Map;

/** Before Spring's own handler, which would answer invalid values without saying which field is meant. */
@Order(Ordered.HIGHEST_PRECEDENCE)
@RestControllerAdvice
public class AccountExceptionHandler {
	@ExceptionHandler({InvalidCredentialsException.class, AccountLockedException.class})
	public ResponseEntity<ProblemDetail> invalidCredentials() {
		return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
				.body(problem(HttpStatus.UNAUTHORIZED, "Invalid credentials"));
	}

	@ExceptionHandler(ActivationLinkGoneException.class)
	public ResponseEntity<ProblemDetail> activationLinkGone() {
		return ResponseEntity.status(HttpStatus.GONE)
				.body(problem(HttpStatus.GONE, "Activation link is no longer valid"));
	}

	@ExceptionHandler(AccountConflictException.class)
	public ResponseEntity<ProblemDetail> conflict(AccountConflictException exception) {
		ProblemDetail problem = problem(
				HttpStatus.CONFLICT, "Registration could not be completed");
		if (exception.getField() != null) {
			problem.setProperty("errors", List.of(Map.of("field", exception.getField(), "message", "Already in use")));
		}
		return ResponseEntity.status(HttpStatus.CONFLICT).body(problem);
	}

	@ExceptionHandler(ProviderProfileConflictException.class)
	public ResponseEntity<ProblemDetail> profileConflict(ProviderProfileConflictException exception) {
		ProblemDetail problem = problem(
				HttpStatus.CONFLICT, "Profile could not be updated");
		problem.setProperty("errors", List.of(Map.of("field", exception.getField(), "message", "Already in use")));
		return ResponseEntity.status(HttpStatus.CONFLICT).body(problem);
	}

	@ExceptionHandler(CountryChangeCooldownException.class)
	public ResponseEntity<ProblemDetail> countryChangeCooldown(CountryChangeCooldownException exception) {
		ProblemDetail problem = problem(
				HttpStatus.CONFLICT, exception.getMessage());
		problem.setProperty("code", "COUNTRY_CHANGE_COOLDOWN");
		problem.setProperty("nextAllowedAt", exception.nextAllowedAt());
		return ResponseEntity.status(HttpStatus.CONFLICT).body(problem);
	}

	@ExceptionHandler({AccountUnavailableException.class, CircuitOpenException.class,
			RedisConnectionFailureException.class, CannotGetJdbcConnectionException.class,
			DataAccessResourceFailureException.class, TransientDataAccessResourceException.class,
			QueryTimeoutException.class, TransactionException.class})
	public ResponseEntity<ProblemDetail> unavailable() {
		return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
				.header(HttpHeaders.RETRY_AFTER, "10")
				.body(problem(
						HttpStatus.SERVICE_UNAVAILABLE,
						"Authentication storage is temporarily unavailable"));
	}

	@ExceptionHandler(MailException.class)
	public ResponseEntity<ProblemDetail> mailUnavailable() {
		return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
				.header(HttpHeaders.RETRY_AFTER, "10")
				.body(problem(
						HttpStatus.SERVICE_UNAVAILABLE,
						"Activation email delivery is temporarily unavailable"));
	}

	@ExceptionHandler({IllegalArgumentException.class, HttpMessageNotReadableException.class})
	public ResponseEntity<ProblemDetail> invalidRequest() {
		return invalidRequest("request");
	}

	@ExceptionHandler(MissingServletRequestPartException.class)
	public ResponseEntity<ProblemDetail> missingUploadPart(MissingServletRequestPartException exception) {
		ProblemDetail problem = problem(HttpStatus.BAD_REQUEST, "Missing upload part");
		problem.setProperty("errors", List.of(Map.of(
				"field", exception.getRequestPartName(), "message", "Required")));
		return ResponseEntity.badRequest().body(problem);
	}

	@ExceptionHandler(MaxUploadSizeExceededException.class)
	public ResponseEntity<ProblemDetail> uploadTooLarge() {
		return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE)
				.body(problem(HttpStatus.PAYLOAD_TOO_LARGE, "Logo file must be 5 MiB or smaller"));
	}

	@ExceptionHandler(FieldValidationException.class)
	public ResponseEntity<ProblemDetail> fieldValidation(FieldValidationException exception) {
		return invalidRequest(exception.getField());
	}

	@ExceptionHandler(MethodArgumentNotValidException.class)
	public ResponseEntity<ProblemDetail> validation(MethodArgumentNotValidException exception) {
		List<Map<String, String>> errors = exception.getBindingResult().getFieldErrors().stream()
				.sorted(Comparator.comparing(FieldError::getField))
				.map(error -> Map.of("field", error.getField(), "message", "Invalid value"))
				.distinct()
				.toList();
		ProblemDetail problem = problem(HttpStatus.BAD_REQUEST, "Invalid request");
		problem.setProperty("errors", errors);
		return ResponseEntity.badRequest().body(problem);
	}

	private static ResponseEntity<ProblemDetail> invalidRequest(String field) {
		ProblemDetail problem = problem(HttpStatus.BAD_REQUEST, "Invalid request");
		problem.setProperty("errors", List.of(Map.of("field", field, "message", "Invalid value")));
		return ResponseEntity.badRequest().body(problem);
	}

	private static ProblemDetail problem(HttpStatus status, String message) {
		ProblemDetail body = ProblemDetail.forStatusAndDetail(status, message);
		body.setProperty("message", message);
		return body;
	}
}
