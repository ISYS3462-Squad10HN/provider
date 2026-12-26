package squad10.group20.providerproperty.controller;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.ErrorResponse;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/** Refusals made before a controller is chosen, so they aren't only about the catalogue's controllers. */
@RestControllerAdvice
public class RequestSizeErrors {
    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<CatalogueErrors.Error> uploadTooLarge() {
        return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE)
                .body(new CatalogueErrors.Error("File exceeds the upload size limit.", null));
    }

    @ExceptionHandler({HttpRequestMethodNotSupportedException.class, HttpMediaTypeNotSupportedException.class,
            NoResourceFoundException.class, MissingServletRequestPartException.class})
    public ResponseEntity<CatalogueErrors.Error> refused(ErrorResponse refusal) {
        return ResponseEntity.status(refusal.getStatusCode()).headers(refusal.getHeaders())
                .contentType(MediaType.APPLICATION_JSON)
                .body(new CatalogueErrors.Error(refusal.getBody().getDetail(), null));
    }

    @ExceptionHandler(MultipartException.class)
    public ResponseEntity<CatalogueErrors.Error> brokenUpload() {
        return ResponseEntity.badRequest().body(new CatalogueErrors.Error("The upload can't be read.", null));
    }
}
