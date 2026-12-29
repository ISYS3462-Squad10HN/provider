package squad10.group20.subscription.service;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

/** Answers like Stripe's Checkout Sessions API, so the real client library is tested over HTTP. */
class StripeStandIn implements AutoCloseable {
	static class Session {
		String id;
		String reference;
		String currency;
		long amount;
		String status = "open";
		String paymentStatus = "unpaid";
		Instant paidAt;
		Map<String, String> request;
	}

	final Map<String, Session> sessions = new ConcurrentHashMap<>();
	final List<String> idempotencyKeys = new CopyOnWriteArrayList<>();
	volatile boolean down;
	/** Set to make two requests for a page arrive together: the first gets it, the second an error afterwards. */
	volatile CyclicBarrier twoAtOnce;
	private final Map<String, Session> byIdempotencyKey = new ConcurrentHashMap<>();
	private final AtomicInteger next = new AtomicInteger();
	private final HttpServer server;

	StripeStandIn() throws IOException {
		server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
		server.setExecutor(Executors.newCachedThreadPool());
		server.createContext("/v1/checkout/sessions", this::handle);
		server.start();
	}

	String url() {
		return "http://127.0.0.1:" + server.getAddress().getPort();
	}

	void reset() {
		sessions.clear();
		idempotencyKeys.clear();
		byIdempotencyKey.clear();
		down = false;
		twoAtOnce = null;
	}

	Session only() {
		if (sessions.size() != 1) {
			throw new AssertionError("Expected one payment page, found " + sessions.size());
		}
		return sessions.values().iterator().next();
	}

	void pay(String id, Instant when) {
		Session session = sessions.get(id);
		session.paidAt = when;
		session.paymentStatus = "paid";
		session.status = "complete";
	}

	private void handle(HttpExchange exchange) throws IOException {
		if (down) {
			answer(exchange, 500, "{\"error\":{\"type\":\"api_error\",\"message\":\"down\"}}");
			return;
		}
		if ("POST".equals(exchange.getRequestMethod())) {
			String key = exchange.getRequestHeaders().getFirst("Idempotency-Key");
			idempotencyKeys.add(key);
			Map<String, String> form = form(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
			if (twoAtOnce != null && waitForBoth() == 0) {
				answer(exchange, 500, "{\"error\":{\"type\":\"api_error\",\"message\":\"down\"}}");
				return;
			}
			Session session = byIdempotencyKey.computeIfAbsent(key, unused -> create(form));
			answer(exchange, 200, json(session));
			return;
		}
		String path = exchange.getRequestURI().getPath();
		Session session = sessions.get(path.substring(path.lastIndexOf('/') + 1));
		if (session == null) {
			answer(exchange, 404, "{\"error\":{\"type\":\"invalid_request_error\",\"code\":\"resource_missing\","
					+ "\"message\":\"No such checkout.session\"}}");
			return;
		}
		answer(exchange, 200, json(session));
	}

	private int waitForBoth() {
		try {
			int place = twoAtOnce.await(5, TimeUnit.SECONDS);
			if (place == 0) {
				// Long enough for the other answer to be saved.
				Thread.sleep(500);
			}
			return place;
		} catch (Exception exception) {
			throw new IllegalStateException(exception);
		}
	}

	private Session create(Map<String, String> form) {
		Session session = new Session();
		session.id = "cs_test_" + next.incrementAndGet();
		session.reference = form.get("client_reference_id");
		session.currency = form.get("line_items[0][price_data][currency]");
		session.amount = Long.parseLong(form.get("line_items[0][price_data][unit_amount]"));
		session.request = form;
		sessions.put(session.id, session);
		return session;
	}

	private static String json(Session session) {
		List<String> fields = new ArrayList<>();
		fields.add("\"id\":\"" + session.id + "\"");
		fields.add("\"object\":\"checkout.session\"");
		fields.add("\"client_reference_id\":\"" + session.reference + "\"");
		fields.add("\"amount_total\":" + session.amount);
		fields.add("\"currency\":\"" + session.currency + "\"");
		fields.add("\"status\":\"" + session.status + "\"");
		fields.add("\"payment_status\":\"" + session.paymentStatus + "\"");
		// Stripe drops the address once the page is no longer open.
		fields.add("\"url\":" + (session.status.equals("open") ? "\"https://checkout.test/" + session.id + "\"" : "null"));
		fields.add("\"payment_intent\":" + (session.paidAt == null ? "null"
				: "{\"id\":\"pi_1\",\"object\":\"payment_intent\",\"latest_charge\":{\"id\":\"ch_1\",\"object\":\"charge\","
						+ "\"created\":" + session.paidAt.getEpochSecond()
						+ ",\"receipt_url\":\"https://receipt.test/" + session.id + "\"}}"));
		return "{" + String.join(",", fields) + "}";
	}

	private static Map<String, String> form(String body) {
		Map<String, String> form = new LinkedHashMap<>();
		for (String pair : body.split("&")) {
			String[] parts = pair.split("=", 2);
			form.put(URLDecoder.decode(parts[0], StandardCharsets.UTF_8),
					URLDecoder.decode(parts[1], StandardCharsets.UTF_8));
		}
		return form;
	}

	private static void answer(HttpExchange exchange, int status, String body) throws IOException {
		byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
		exchange.getResponseHeaders().add("Content-Type", "application/json");
		// The library tries again on its own unless told not to; one answer is enough here.
		exchange.getResponseHeaders().add("Stripe-Should-Retry", "false");
		exchange.sendResponseHeaders(status, bytes.length);
		try (OutputStream out = exchange.getResponseBody()) {
			out.write(bytes);
		}
	}

	@Override
	public void close() {
		server.stop(0);
	}
}
