package squad10.group20.account.service.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.verify;

import squad10.group20.account.config.AccountProperties;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;

class SmtpActivationEmailSenderTest {
	@Test
	void sendsActivationLinkToConfiguredFrontendUrl() {
		JavaMailSender mailSender = org.mockito.Mockito.mock(JavaMailSender.class);
		AccountProperties properties = new AccountProperties();
		properties.setActivationUrl("https://portal.example/activate");
		properties.setMailFrom("accounts@example.com");
		SmtpActivationEmailSender sender = new SmtpActivationEmailSender(mailSender, properties);

		sender.sendActivationEmail("provider@example.com", "abc_123-token");

		ArgumentCaptor<SimpleMailMessage> message = ArgumentCaptor.forClass(SimpleMailMessage.class);
		verify(mailSender).send(message.capture());
		assertEquals("accounts@example.com", message.getValue().getFrom());
		assertEquals("provider@example.com", message.getValue().getTo()[0]);
		assertEquals("Activate your Provider Portal account", message.getValue().getSubject());
		org.junit.jupiter.api.Assertions.assertTrue(
				message.getValue().getText().contains(
						"https://portal.example/activate?activationToken=abc_123-token"));
	}
}
