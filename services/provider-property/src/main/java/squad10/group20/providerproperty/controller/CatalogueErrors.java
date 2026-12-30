package squad10.group20.providerproperty.controller;

import java.util.List;
import org.springframework.dao.DataAccessException;
import org.springframework.transaction.TransactionException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import squad10.group20.providerproperty.service.CatalogueException;

@RestControllerAdvice(assignableTypes={CatalogueController.class, CatalogueMediaController.class, RoomSearchController.class, PortalCatalogueController.class, BookingInventoryController.class, InternalPolicyController.class})
public class CatalogueErrors {
    public record FieldError(String field, String message) {}
    public record Error(String message, List<FieldError> errors, String code) {
        Error(String message) { this(message, null, null); }
        Error(String message, List<FieldError> errors) { this(message, errors, null); }
    }

    @ExceptionHandler(org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class)
    public ResponseEntity<Error> invalidParameter(org.springframework.web.method.annotation.MethodArgumentTypeMismatchException exception) {
        return ResponseEntity.badRequest().body(new Error("Invalid parameter.",
                List.of(new FieldError(exception.getName(), "Invalid value."))));
    }

    @ExceptionHandler(org.springframework.web.bind.MissingServletRequestParameterException.class)
    public ResponseEntity<Error> missingParameter(org.springframework.web.bind.MissingServletRequestParameterException exception) {
        return ResponseEntity.badRequest().body(new Error("Missing parameter.",
                List.of(new FieldError(exception.getParameterName(), "Required."))));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Error> validation(MethodArgumentNotValidException exception) {
        var errors = exception.getBindingResult().getFieldErrors().stream()
                .map(e -> new FieldError(e.getField(), e.getDefaultMessage() == null ? "Invalid value." : e.getDefaultMessage())).toList();
        return ResponseEntity.badRequest().body(new Error("Validation failed.", errors));
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Error> status(ResponseStatusException exception) {
        return ResponseEntity.status(exception.getStatusCode()).body(new Error(
                exception.getReason() == null ? "Request failed." : exception.getReason()));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Error> malformed() {
        return ResponseEntity.badRequest().body(new Error("Invalid request body."));
    }

    @ExceptionHandler(CatalogueException.class)
    public ResponseEntity<Error> catalogue(CatalogueException exception) {
        HttpStatus status = switch (exception.kind()) {
            case MISSING -> HttpStatus.NOT_FOUND;
            case CONFLICT -> HttpStatus.CONFLICT;
            case INVALID -> HttpStatus.BAD_REQUEST;
        };
        return ResponseEntity.status(status)
                .body(new Error(exception.getMessage(), exception.field() == null ? null
                        : List.of(new FieldError(exception.field(), exception.getMessage())), exception.code()));
    }

    @ExceptionHandler({DataAccessException.class, TransactionException.class})
    public ResponseEntity<Error> unavailable() {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(new Error("Catalogue unavailable."));
    }
}
