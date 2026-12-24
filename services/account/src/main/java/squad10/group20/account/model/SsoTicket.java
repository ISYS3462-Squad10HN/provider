package squad10.group20.account.model;

public record SsoTicket(String type, SsoIdentity identity, String providerId) {
}
