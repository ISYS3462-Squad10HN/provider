package squad10.group20.gateway;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.InetSocketAddress;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;

/** Whoever can choose their own address here can guess passwords without a limit. */
class CallerAddressTest {
	private final CallerAddress addresses = new CallerAddress("10\\.0\\.0\\.[12]");

	@ParameterizedTest
	@CsvSource(delimiter = '|', nullValues = "none", textBlock = """
			203.0.113.7 | none                               | 203.0.113.7
			203.0.113.7 | 1.2.3.4                            | 203.0.113.7
			203.0.113.7 | 10.0.0.1                           | 203.0.113.7
			10.0.0.1    | 203.0.113.7                        | 203.0.113.7
			10.0.0.1    | 1.2.3.4, 203.0.113.7               | 203.0.113.7
			10.0.0.1    | 1.2.3.4, 203.0.113.7, 10.0.0.2     | 203.0.113.7
			10.0.0.1    | 1.2.3.4, 10.0.0.2, 203.0.113.7     | 203.0.113.7
			10.0.0.1    | none                               | 10.0.0.1
			10.0.0.11   | 1.2.3.4                            | 10.0.0.11
			""")
	void onlyAProxyOfOursMaySayWhoTheCallerIs(String connection, String forwarded, String caller) {
		var request = MockServerHttpRequest.get("/").remoteAddress(new InetSocketAddress(connection, 1234));
		if (forwarded != null) {
			request.header("X-Forwarded-For", forwarded);
		}
		assertThat(addresses.of(request.build())).isEqualTo(caller);
	}
}
