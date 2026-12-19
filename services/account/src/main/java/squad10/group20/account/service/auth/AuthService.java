package squad10.group20.account.service.auth;

import squad10.group20.account.model.IssuedAuthResult;
import squad10.group20.account.model.ActivationResendRequest;
import squad10.group20.account.model.LoginRequest;
import squad10.group20.account.model.LocalRegistrationRequest;
import squad10.group20.account.model.LocalRegistrationResponse;
import squad10.group20.account.model.SsoAuthenticationRequest;
import squad10.group20.account.model.SsoExchangeResult;
import squad10.group20.account.model.SsoRegistrationRequest;
import squad10.group20.account.model.SsoTicketRequest;

import java.util.List;

public interface AuthService {
	List<String> providers();

	String beginSso(SsoAuthenticationRequest identity);

	IssuedAuthResult login(LoginRequest request);

	LocalRegistrationResponse registerLocal(LocalRegistrationRequest request);

	void activateLocal(String activationToken);

	void resendActivation(ActivationResendRequest request);

	void logout(String accessToken, String refreshToken);

	IssuedAuthResult refresh(String refreshToken);

	SsoExchangeResult exchangeSsoTicket(SsoTicketRequest request);

	IssuedAuthResult registerSso(SsoRegistrationRequest request);
}
