package squad10.group20.account.model;

public record SsoIdentity(String provider, String subject, String email, String name) {
}
