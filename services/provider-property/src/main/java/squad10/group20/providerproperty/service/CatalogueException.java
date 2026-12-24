package squad10.group20.providerproperty.service;

public class CatalogueException extends RuntimeException {
    public enum Kind { MISSING, CONFLICT, INVALID }
    private final Kind kind;
    private final String field;

    public CatalogueException(Kind kind, String message) { this(kind, message, null); }

    /** `field` names the input field the refusal is about. */
    public CatalogueException(Kind kind, String message, String field) {
        super(message);
        this.kind = kind;
        this.field = field;
    }

    public Kind kind() { return kind; }
    public String field() { return field; }
}
