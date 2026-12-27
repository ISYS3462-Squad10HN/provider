package squad10.group20.gateway;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

/** Sends requests to the gateway under test. */
final class Calls {
	private final HttpClient http = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
	private final int port;

	Calls(int port) {
		this.port = port;
	}

	HttpResponse<String> send(String method, String path, String... headers) {
		return send(method, path, new byte[0], headers);
	}

	HttpResponse<String> send(String method, String path, byte[] body, String... headers) {
		HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
				.method(method, HttpRequest.BodyPublishers.ofByteArray(body));
		if (headers.length > 0) {
			request.headers(headers);
		}
		try {
			return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
		} catch (IOException exception) {
			throw new IllegalStateException(exception);
		} catch (InterruptedException exception) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException(exception);
		}
	}

	static String[] signedIn(String token) {
		return new String[] {"Authorization", "Bearer " + token};
	}
}
