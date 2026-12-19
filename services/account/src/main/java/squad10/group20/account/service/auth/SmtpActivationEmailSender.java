package squad10.group20.account.service.auth;

import squad10.group20.account.config.AccountProperties;

import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;
import org.springframework.web.util.UriComponentsBuilder;

@Service
public class SmtpActivationEmailSender implements ActivationEmailSender {
	private final JavaMailSender mailSender;
	private final AccountProperties properties;

	public SmtpActivationEmailSender(JavaMailSender mailSender, AccountProperties properties) {
		this.mailSender = mailSender;
		this.properties = properties;
	}

	@Override
	public void sendActivationEmail(String email, String activationToken) {
		String activationLink = UriComponentsBuilder.fromUriString(properties.getActivationUrl())
				.queryParam("activationToken", activationToken)
				.build()
				.encode()
				.toUriString();
		SimpleMailMessage message = new SimpleMailMessage();
		message.setFrom(properties.getMailFrom());
		message.setTo(email);
		message.setSubject("Activate your Provider Portal account");
		message.setText("Use this link within 24 hours to activate your account:\n\n" + activationLink);
		mailSender.send(message);
	}
}
