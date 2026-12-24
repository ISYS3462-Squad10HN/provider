package squad10.group20.account.service.auth;

public interface ActivationEmailSender {
	void sendActivationEmail(String email, String activationToken);
}
