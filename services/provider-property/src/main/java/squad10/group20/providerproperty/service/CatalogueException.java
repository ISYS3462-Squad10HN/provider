package squad10.group20.providerproperty.service;

public class CatalogueException extends RuntimeException {
    public enum Kind { MISSING, CONFLICT, INVALID }
    private final Kind kind;
    private final String field;
    private final String code;

    public CatalogueException(Kind kind, String message) { this(kind, message, null); }

    /** `field` names the input field the refusal is about. */
    public CatalogueException(Kind kind, String message, String field) {
        this(kind, message, field, null);
    }

    public CatalogueException(Kind kind, String message, String field, String code) {
        super(message);
        this.kind = kind;
        this.field = field;
        this.code = code;
    }

    public Kind kind() { return kind; }
    public String field() { return field; }
    public String code() { return code; }
}
