package squad10.group20.gateway;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpServer;

/** A small web server in place of account or property. It remembers what reached it and answers with its name. */
final class StandInService {
	record Seen(String method, String path, Headers headers, int bodySize) {
	}

	final List<Seen> seen = new CopyOnWriteArrayList<>();
	private final String name;
	private final int port;
	private HttpServer server;
	volatile int status = 200;
	volatile long delayMillis;
	volatile boolean breakOff;
	volatile String errorBody;
	volatile String errorContentType = "application/json";

	StandInService(String name) {
		this.name = name;
		start(0);
		this.port = server.getAddress().getPort();
	}

	String url() {
		return "http://127.0.0.1:" + port;
	}

	void stop() {
		if (server != null) {
			server.stop(0);
			server = null;
		}
	}

	void reset() {
		if (server == null) {
			start(port);
		}
		seen.clear();
		status = 200;
		delayMillis = 0;
		breakOff = false;
		errorBody = null;
		errorContentType = "application/json";
	}

	private void start(int onPort) {
		try {
			server = HttpServer.create(new InetSocketAddress("127.0.0.1", onPort), 0);
		} catch (IOException exception) {
			throw new UncheckedIOException(exception);
		}
		server.setExecutor(Executors.newCachedThreadPool(work -> {
			Thread thread = new Thread(work, name);
			thread.setDaemon(true);
			return thread;
		}));
		server.createContext("/", exchange -> {
			byte[] body = exchange.getRequestBody().readAllBytes();
			seen.add(new Seen(exchange.getRequestMethod(), exchange.getRequestURI().toString(),
					exchange.getRequestHeaders(), body.length));
			if (breakOff) {
				exchange.close();
				return;
			}
			try {
				Thread.sleep(delayMillis);
			} catch (InterruptedException exception) {
				Thread.currentThread().interrupt();
			}
			String error = errorBody;
			byte[] answer = (error == null ? name : error).getBytes(java.nio.charset.StandardCharsets.UTF_8);
			if (error != null) exchange.getResponseHeaders().add("Content-Type", errorContentType);
			exchange.getResponseHeaders().add("Set-Cookie", "from=" + name);
			exchange.sendResponseHeaders(status, answer.length);
			exchange.getResponseBody().write(answer);
			exchange.close();
		});
		server.start();
	}
}
