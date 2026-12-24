package squad10.group20.providerproperty.service;

public class CatalogueException extends RuntimeException {
    public enum Kind { MISSING, CONFLICT, INVALID }
    private final Kind kind;

    public CatalogueException(Kind kind, String message) {
        super(message);
        this.kind = kind;
    }

    public Kind kind() { return kind; }
}
