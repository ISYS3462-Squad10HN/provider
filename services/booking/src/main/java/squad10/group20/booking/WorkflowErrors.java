package squad10.group20.booking;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.TransientDataAccessResourceException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

@RestControllerAdvice(assignableTypes=WorkflowController.class)
public class WorkflowErrors {
    record FieldError(String field, String message) {}
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Error(String message, List<FieldError> errors) {}

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Error> status(ResponseStatusException exception) {
        HttpStatus status = HttpStatus.resolve(exception.getStatusCode().value());
        String message = exception.getReason();
        if (message == null) message = status == null ? "Request failed." : status.getReasonPhrase();
        return ResponseEntity.status(exception.getStatusCode()).headers(exception.getHeaders())
                .body(new Error(message, null));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Error> validation(MethodArgumentNotValidException exception) {
        var errors = exception.getBindingResult().getFieldErrors().stream()
                .map(error -> new FieldError(error.getField(),
                        error.getDefaultMessage() == null ? "Invalid value." : error.getDefaultMessage())).toList();
        return ResponseEntity.badRequest().body(new Error("Validation failed.", errors));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Error> malformed() {
        return ResponseEntity.badRequest().body(new Error("Invalid request body.", null));
    }

    @ExceptionHandler({DataAccessResourceFailureException.class, TransientDataAccessResourceException.class,
            CannotCreateTransactionException.class})
    public ResponseEntity<Error> unavailable() {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(new Error("Booking is temporarily unavailable.", null));
    }
}
