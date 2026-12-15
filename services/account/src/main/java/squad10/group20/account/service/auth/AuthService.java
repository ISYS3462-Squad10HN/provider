package squad10.group20.account.service.auth;

import squad10.group20.account.model.AuthResponse;
import squad10.group20.account.model.LoginRequest;
import squad10.group20.account.model.LocalRegistrationRequest;
import squad10.group20.account.model.LocalRegistrationResponse;
import squad10.group20.account.model.LogoutRequest;
import squad10.group20.account.model.RefreshRequest;
import squad10.group20.account.model.SsoAuthenticationRequest;
import squad10.group20.account.model.SsoExchangeResponse;
import squad10.group20.account.model.SsoRegistrationRequest;
import squad10.group20.account.model.SsoTicketRequest;

import java.util.List;

public interface AuthService {
	List<String> providers();

	String beginSso(SsoAuthenticationRequest identity);

	AuthResponse login(LoginRequest request);

	LocalRegistrationResponse registerLocal(LocalRegistrationRequest request);

	void activateLocal(String activationToken);

	void logout(LogoutRequest request);

	AuthResponse refresh(RefreshRequest request);

	SsoExchangeResponse exchangeSsoTicket(SsoTicketRequest request);

	AuthResponse registerSso(SsoRegistrationRequest request);
}
