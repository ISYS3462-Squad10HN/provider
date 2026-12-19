package squad10.group20.account.model;

import java.util.List;

public record SsoExchangeResponse(
		String status,
		String ticket,
		List<String> missingFields,
		AuthResponse tokens,
		String email,
		String name,
		String provider) {
}
