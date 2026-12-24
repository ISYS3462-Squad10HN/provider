package squad10.group20.account.repository;

import squad10.group20.account.model.SsoTicket;

import java.util.Optional;

public interface SsoTicketRepository {
	String put(SsoTicket ticket);

	Optional<SsoTicket> get(String token);

	Optional<SsoTicket> consume(String token);
}
