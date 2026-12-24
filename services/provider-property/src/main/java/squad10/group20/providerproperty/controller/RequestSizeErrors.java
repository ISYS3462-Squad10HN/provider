package squad10.group20.providerproperty.controller;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

@RestControllerAdvice
public class RequestSizeErrors {
    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<CatalogueErrors.Error> uploadTooLarge() {
        return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE)
                .body(new CatalogueErrors.Error("File exceeds the upload size limit.", null));
    }
}
