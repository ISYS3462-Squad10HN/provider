package squad10.group20.account.controller;

import squad10.group20.account.service.AccountConflictException;
import squad10.group20.account.service.AccountUnavailableException;
import squad10.group20.account.service.CircuitOpenException;
import squad10.group20.account.service.InvalidCredentialsException;

import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.dao.TransientDataAccessResourceException;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.CannotGetJdbcConnectionException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class AccountExceptionHandler {
	@ExceptionHandler(InvalidCredentialsException.class)
	public ResponseEntity<ProblemDetail> invalidCredentials() {
		return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
				.body(ProblemDetail.forStatusAndDetail(HttpStatus.UNAUTHORIZED, "Invalid credentials or expired ticket"));
	}

	@ExceptionHandler(AccountConflictException.class)
	public ResponseEntity<ProblemDetail> conflict(AccountConflictException exception) {
		return ResponseEntity.status(HttpStatus.CONFLICT)
				.body(ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, exception.getMessage()));
	}

	@ExceptionHandler({AccountUnavailableException.class, CircuitOpenException.class,
			RedisConnectionFailureException.class, CannotGetJdbcConnectionException.class,
			DataAccessResourceFailureException.class, TransientDataAccessResourceException.class,
			QueryTimeoutException.class})
	public ResponseEntity<ProblemDetail> unavailable() {
		return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
				.header(HttpHeaders.RETRY_AFTER, "10")
				.body(ProblemDetail.forStatusAndDetail(
						HttpStatus.SERVICE_UNAVAILABLE,
						"Authentication storage is temporarily unavailable"));
	}

	@ExceptionHandler(IllegalArgumentException.class)
	public ResponseEntity<ProblemDetail> invalidRequest(IllegalArgumentException exception) {
		return ResponseEntity.badRequest()
				.body(ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, exception.getMessage()));
	}
}
