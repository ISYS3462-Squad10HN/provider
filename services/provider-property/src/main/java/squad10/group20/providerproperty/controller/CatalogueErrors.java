package squad10.group20.providerproperty.controller;

import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import squad10.group20.providerproperty.service.CatalogueException;

@RestControllerAdvice(assignableTypes={CatalogueController.class, CatalogueMediaController.class})
public class CatalogueErrors {
    public record Error(String message) {}

    @ExceptionHandler(CatalogueException.class)
    public ResponseEntity<Error> catalogue(CatalogueException exception) {
        HttpStatus status = switch (exception.kind()) {
            case MISSING -> HttpStatus.NOT_FOUND;
            case CONFLICT -> HttpStatus.CONFLICT;
            case INVALID -> HttpStatus.BAD_REQUEST;
        };
        return ResponseEntity.status(status)
                .body(new Error(exception.getMessage()));
    }

    @ExceptionHandler(DataAccessException.class)
    public ResponseEntity<Error> unavailable() {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(new Error("Catalogue unavailable."));
    }
}
