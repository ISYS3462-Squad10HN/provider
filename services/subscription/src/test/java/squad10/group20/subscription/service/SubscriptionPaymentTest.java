package squad10.group20.subscription.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import squad10.group20.subscription.TestTokens;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The whole service over HTTP, with a real PostgreSQL and a stand-in for Stripe. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@EnabledIfEnvironmentVariable(named = "SUBSCRIPTION_TEST_JDBC_URL", matches = ".+")
class SubscriptionPaymentTest {
	private static final String SAKURA = "provider-sakura";
	private static final String HANOK = "provider-hanok";
	private static final String PARTNER_NETWORK = "/api/subscriptions/partner-network";
	private static final String CHECKOUT = PARTNER_NETWORK + "/checkout";
	private static final StripeStandIn STRIPE = standIn();
	private static final MovableClock CLOCK = new MovableClock();

	@LocalServerPort
	int port;
	@Autowired
	JdbcClient db;
	@Autowired
	UnfinishedPayments unfinishedPayments;
	@MockitoBean
	StringRedisTemplate redis;
	private final HttpClient http = HttpClient.newHttpClient();
	private final JsonMapper json = new JsonMapper();

	@DynamicPropertySource
	static void settings(DynamicPropertyRegistry registry) {
		registry.add("spring.datasource.url", () -> System.getenv("SUBSCRIPTION_TEST_JDBC_URL"));
		registry.add("spring.datasource.username", () -> System.getenv("SUBSCRIPTION_TEST_DB_USER"));
		registry.add("spring.datasource.password", () -> System.getenv("SUBSCRIPTION_TEST_DB_PASSWORD"));
		registry.add("subscription.jwe-key", () -> TestTokens.KEY);
		registry.add("subscription.web-url", () -> "https://portal.test/");
		registry.add("subscription.check-every", () -> "1h");
		registry.add("subscription.stripe.secret-key", () -> "sk_test_standin");
		registry.add("subscription.stripe.api-base", STRIPE::url);
	}

	@TestConfiguration
	static class Time {
		@Bean
		@Primary
		Clock testClock() {
			return CLOCK;
		}
	}

	@BeforeEach
	void cleanStart() {
		db.sql("TRUNCATE pms_subscription, pms_subscription_payment").update();
		STRIPE.reset();
		CLOCK.set("2027-01-05T03:00:00Z");
		when(redis.hasKey(anyString())).thenReturn(false);
	}

	@AfterAll
	static void stop() {
		STRIPE.close();
	}

	@Test
	void showsAProviderWhoNeverPaid() {
		JsonNode network = get(SAKURA, PARTNER_NETWORK).body();

		assertThat(network).isEqualTo(json.readTree("""
				{"status": "NONE", "active": false, "startedAt": null, "endsAt": null, "annualFee": 200.00,
				 "currency": "USD", "renewFrom": null}
				"""));
		assertThat(get(SAKURA, PARTNER_NETWORK + "/payments").body()).isEmpty();
	}

	@Test
	void opensAStripePageForTwoHundredDollars() {
		Answer start = post(SAKURA, CHECKOUT);

		var page = STRIPE.only();
		assertThat(start.status()).isEqualTo(200);
		assertThat(start.body().get("checkoutUrl").asString()).isEqualTo("https://checkout.test/" + page.id);
		assertThat(page.request).containsEntry("mode", "payment")
				.containsEntry("line_items[0][price_data][unit_amount]", "20000")
				.containsEntry("line_items[0][price_data][currency]", "usd")
				.containsEntry("line_items[0][quantity]", "1")
				.containsEntry("success_url",
						"https://portal.test/subscription/return?session_id={CHECKOUT_SESSION_ID}")
				.containsEntry("cancel_url", "https://portal.test/subscription/return?result=cancelled");
		assertThat(status(SAKURA)).isEqualTo("NONE");
	}

	@Test
	void aPaymentStartsOneYear() {
		String session = startPaying(SAKURA);
		STRIPE.pay(session, CLOCK.instant());

		JsonNode result = result(SAKURA, session).body();
		JsonNode network = get(SAKURA, PARTNER_NETWORK).body();
		JsonNode payments = get(SAKURA, PARTNER_NETWORK + "/payments").body();

		assertThat(result.get("status").asString()).isEqualTo("PAID");
		assertThat(result.get("validUntil").asString()).isEqualTo("2028-01-04T12:00:00Z");
		assertThat(network.get("status").asString()).isEqualTo("ACTIVE");
		assertThat(network.get("startedAt").asString()).isEqualTo("2027-01-05T12:00:00Z");
		assertThat(network.get("endsAt").asString()).isEqualTo("2028-01-04T12:00:00Z");
		assertThat(network.get("renewFrom").asString()).isEqualTo("2027-12-05T12:00:00Z");
		assertThat(payments).hasSize(1);
		assertThat(payments.get(0).get("status").asString()).isEqualTo("PAID");
		assertThat(payments.get(0).get("paidAt").asString()).isEqualTo("2027-01-05T03:00:00Z");
		assertThat(payments.get(0).get("receiptUrl").asString()).isEqualTo("https://receipt.test/" + session);
	}

	@Test
	void theYearStartsOnTheDayInJapanAndKorea() {
		// 01:30 on 6 January in Tokyo and Seoul.
		CLOCK.set("2027-01-05T16:30:00Z");
		pay(SAKURA);

		JsonNode network = get(SAKURA, PARTNER_NETWORK).body();

		assertThat(network.get("startedAt").asString()).isEqualTo("2027-01-06T12:00:00Z");
		assertThat(network.get("endsAt").asString()).isEqualTo("2028-01-05T12:00:00Z");
	}

	@Test
	void staysActiveUntilTheEndOfTheLastDay() {
		pay(SAKURA);

		CLOCK.set("2028-01-04T14:59:59Z");
		assertThat(status(SAKURA)).isEqualTo("ACTIVE");
		CLOCK.set("2028-01-04T15:00:00Z");
		JsonNode ended = get(SAKURA, PARTNER_NETWORK).body();
		assertThat(ended.get("status").asString()).isEqualTo("EXPIRED");
		assertThat(ended.get("active").asBoolean()).isFalse();
		assertThat(ended.get("endsAt").asString()).isEqualTo("2028-01-04T12:00:00Z");
		assertThat(ended.get("renewFrom").isNull()).isTrue();
	}

	@Test
	void aLeapDayStartsAFullYear() {
		CLOCK.set("2028-02-29T03:00:00Z");
		pay(SAKURA);

		assertThat(get(SAKURA, PARTNER_NETWORK).body().get("endsAt").asString()).isEqualTo("2029-02-27T12:00:00Z");
	}

	@Test
	void pressingAgainOpensTheSamePage() {
		Answer first = post(SAKURA, CHECKOUT);
		Answer second = post(SAKURA, CHECKOUT);

		assertThat(second.status()).isEqualTo(200);
		assertThat(second.body()).isEqualTo(first.body());
		assertThat(STRIPE.sessions).hasSize(1);
	}

	@Test
	void pressingInManyTabsAtOnceOpensOnePage() throws Exception {
		List<Answer> answers = atOnce(8, () -> post(SAKURA, CHECKOUT));

		assertThat(answers).extracting(Answer::status).containsOnly(200);
		assertThat(answers).extracting(answer -> answer.body().get("checkoutUrl").asString())
				.containsOnly("https://checkout.test/" + STRIPE.only().id);
		assertThat(STRIPE.idempotencyKeys).containsOnly(STRIPE.idempotencyKeys.getFirst());
	}

	@Test
	void aTabThatFailsDoesNotCloseThePageOfTheOther() throws Exception {
		STRIPE.twoAtOnce = new CyclicBarrier(2);

		List<Answer> answers = atOnce(2, () -> post(SAKURA, CHECKOUT));
		STRIPE.pay(STRIPE.only().id, CLOCK.instant());
		unfinishedPayments.check();

		assertThat(answers).extracting(Answer::status).containsExactlyInAnyOrder(200, 503);
		assertThat(status(SAKURA)).isEqualTo("ACTIVE");
	}

	@Test
	void confirmingOnePaymentManyTimesAddsOneYear() throws Exception {
		String session = startPaying(SAKURA);
		STRIPE.pay(session, CLOCK.instant());

		List<Answer> answers = atOnce(8, () -> {
			unfinishedPayments.check();
			return result(SAKURA, session);
		});

		assertThat(answers).extracting(answer -> answer.body().get("validUntil").asString())
				.containsOnly("2028-01-04T12:00:00Z");
		assertThat(get(SAKURA, PARTNER_NETWORK).body().get("endsAt").asString()).isEqualTo("2028-01-04T12:00:00Z");
		assertThat(get(SAKURA, PARTNER_NETWORK + "/payments").body()).hasSize(1);
	}

	@Test
	void aPaidPageCannotBePaidAgain() {
		String session = startPaying(SAKURA);
		STRIPE.pay(session, CLOCK.instant());

		// Pressed again in another tab, before anyone asked how the payment ended.
		Answer again = post(SAKURA, CHECKOUT);

		assertThat(again.status()).isEqualTo(409);
		assertThat(again.message()).isEqualTo("Your payment went through. Reload the page.");
		assertThat(status(SAKURA)).isEqualTo("ACTIVE");
		assertThat(STRIPE.sessions).hasSize(1);
	}

	@Test
	void renewingOpensThirtyDaysBeforeTheEnd() {
		pay(SAKURA);

		CLOCK.set("2027-12-04T14:59:59Z");
		Answer early = post(SAKURA, CHECKOUT);
		CLOCK.set("2027-12-04T15:00:00Z");
		Answer open = post(SAKURA, CHECKOUT);

		assertThat(early.status()).isEqualTo(409);
		assertThat(early.message()).isEqualTo("You can renew from 5 Dec 2027.");
		assertThat(open.status()).isEqualTo(200);
	}

	@Test
	void renewingEarlyLosesNoDays() {
		pay(SAKURA);
		CLOCK.set("2027-12-20T03:00:00Z");
		pay(SAKURA);

		JsonNode network = get(SAKURA, PARTNER_NETWORK).body();
		JsonNode newest = get(SAKURA, PARTNER_NETWORK + "/payments").body().get(0);

		assertThat(network.get("startedAt").asString()).isEqualTo("2027-01-05T12:00:00Z");
		assertThat(network.get("endsAt").asString()).isEqualTo("2029-01-04T12:00:00Z");
		assertThat(newest.get("periodStart").asString()).isEqualTo("2028-01-05T12:00:00Z");
		assertThat(newest.get("periodEnd").asString()).isEqualTo("2029-01-04T12:00:00Z");
		assertThat(post(SAKURA, CHECKOUT).message()).isEqualTo("You can renew from 5 Dec 2028.");
	}

	@Test
	void payingAfterItEndedStartsANewYearThatDay() {
		pay(SAKURA);
		CLOCK.set("2028-03-01T03:00:00Z");
		pay(SAKURA);

		JsonNode network = get(SAKURA, PARTNER_NETWORK).body();
		assertThat(network.get("startedAt").asString()).isEqualTo("2028-03-01T12:00:00Z");
		assertThat(network.get("endsAt").asString()).isEqualTo("2029-02-28T12:00:00Z");
	}

	@Test
	void someoneWhoClosesThePageAfterPayingStillGetsTheYear() {
		String session = startPaying(SAKURA);
		STRIPE.pay(session, CLOCK.instant());
		// Found a day later: the year still counts from the day it was paid.
		CLOCK.set("2027-01-06T03:00:00Z");

		unfinishedPayments.check();

		assertThat(get(SAKURA, PARTNER_NETWORK).body().get("startedAt").asString()).isEqualTo("2027-01-05T12:00:00Z");
	}

	@Test
	void aPageThatClosedUnpaidChangesNothing() {
		String session = startPaying(SAKURA);
		assertThat(result(SAKURA, session).body().get("status").asString()).isEqualTo("PENDING");
		STRIPE.sessions.get(session).status = "expired";

		JsonNode result = result(SAKURA, session).body();

		assertThat(result.get("status").asString()).isEqualTo("CANCELLED");
		assertThat(result.get("validUntil").isNull()).isTrue();
		assertThat(status(SAKURA)).isEqualTo("NONE");
		assertThat(get(SAKURA, PARTNER_NETWORK + "/payments").body()).isEmpty();
	}

	@Test
	void anExpiredPageIsReplacedByANewOne() {
		String first = startPaying(SAKURA);
		STRIPE.sessions.get(first).status = "expired";

		Answer again = post(SAKURA, CHECKOUT);

		assertThat(again.status()).isEqualTo(200);
		assertThat(again.body().get("checkoutUrl").asString()).doesNotEndWith(first);
		assertThat(STRIPE.sessions).hasSize(2);
	}

	@Test
	void aPageStripeForgotDoesNotBlockTheNextOne() {
		STRIPE.sessions.remove(startPaying(SAKURA));

		assertThat(post(SAKURA, CHECKOUT).status()).isEqualTo(200);
	}

	@Test
	void waitsWhileStripeConfirmsTheMoney() {
		String session = startPaying(SAKURA);
		STRIPE.sessions.get(session).status = "complete";

		assertThat(result(SAKURA, session).body().get("status").asString()).isEqualTo("PENDING");
		assertThat(status(SAKURA)).isEqualTo("PROCESSING");
		assertThat(post(SAKURA, CHECKOUT).message()).isEqualTo("Your last payment is still being confirmed.");

		STRIPE.pay(session, CLOCK.instant());
		unfinishedPayments.check();
		assertThat(status(SAKURA)).isEqualTo("ACTIVE");
	}

	@Test
	void aWrongAmountOrSomeoneElsesPageAddsNoYear() {
		String wrongAmount = startPaying(SAKURA);
		STRIPE.sessions.get(wrongAmount).amount = 1;
		STRIPE.pay(wrongAmount, CLOCK.instant());
		String wrongPayment = startPaying(HANOK);
		STRIPE.sessions.get(wrongPayment).reference = "00000000-0000-0000-0000-000000000000";
		STRIPE.pay(wrongPayment, CLOCK.instant());

		unfinishedPayments.check();

		assertThat(result(SAKURA, wrongAmount).status()).isEqualTo(500);
		assertThat(status(SAKURA)).isEqualTo("NONE");
		assertThat(status(HANOK)).isEqualTo("NONE");
	}

	@Test
	void oneBadPaymentDoesNotStopTheOthers() {
		STRIPE.sessions.get(startPaying(SAKURA)).amount = 1;
		STRIPE.pay(startPaying(HANOK), CLOCK.instant());

		unfinishedPayments.check();

		assertThat(status(HANOK)).isEqualTo("ACTIVE");
	}

	@Test
	void providersOnlySeeTheirOwnPayments() {
		String session = startPaying(SAKURA);
		STRIPE.pay(session, CLOCK.instant());
		result(SAKURA, session);

		assertThat(result(HANOK, session).status()).isEqualTo(404);
		assertThat(result(SAKURA, "cs_test_unknown").message()).isEqualTo("Payment not found.");
		assertThat(status(HANOK)).isEqualTo("NONE");
		assertThat(get(HANOK, PARTNER_NETWORK + "/payments").body()).isEmpty();
	}

	@Test
	void stripeDownIsSaidAndTheNextTryWorks() {
		STRIPE.down = true;
		Answer failed = post(SAKURA, CHECKOUT);
		assertThat(failed.status()).isEqualTo(503);
		assertThat(failed.message()).isEqualTo("Payments aren't available right now. Try again shortly.");

		STRIPE.down = false;
		String session = startPaying(SAKURA);
		STRIPE.pay(session, CLOCK.instant());
		STRIPE.down = true;
		assertThat(result(SAKURA, session).status()).isEqualTo(503);
		assertThat(status(SAKURA)).isEqualTo("NONE");

		STRIPE.down = false;
		assertThat(result(SAKURA, session).body().get("status").asString()).isEqualTo("PAID");
	}

	@Test
	void aPaymentInterruptedBeforeItsPageOpenedCanBeRepeated() {
		startPaying(SAKURA);
		// As if the service stopped before it saved Stripe's answer.
		db.sql("UPDATE pms_subscription_payment SET external_payment_reference = NULL, checkout_url = NULL").update();

		assertThat(post(SAKURA, CHECKOUT).body().get("checkoutUrl").asString())
				.isEqualTo("https://checkout.test/" + STRIPE.only().id);

		db.sql("UPDATE pms_subscription_payment SET external_payment_reference = NULL, checkout_url = NULL").update();
		CLOCK.set("2027-01-05T04:00:00Z");
		assertThat(post(SAKURA, CHECKOUT).status()).isEqualTo(200);
		assertThat(STRIPE.sessions).hasSize(2);
	}

	@Test
	void needsAValidTokenThatWasNotSignedOut() {
		assertThat(call(request(PARTNER_NETWORK).GET()).status()).isEqualTo(401);
		assertThat(call(request(PARTNER_NETWORK).header("Authorization", "Bearer nonsense").GET()).message())
				.isEqualTo("Sign in to continue.");

		when(redis.hasKey("account:revoked-access:token-" + SAKURA)).thenReturn(true);
		assertThat(get(SAKURA, PARTNER_NETWORK).status()).isEqualTo(401);
		assertThat(post(SAKURA, CHECKOUT).status()).isEqualTo(401);
		assertThat(STRIPE.sessions).isEmpty();

		when(redis.hasKey(anyString())).thenThrow(new QueryTimeoutException("Redis is down"));
		assertThat(get(SAKURA, PARTNER_NETWORK).status()).isEqualTo(503);
	}

	@Test
	void unknownAddressesAndMethodsGetAMessageToo() {
		Answer unknown = get(SAKURA, "/api/subscriptions/nothing");
		Answer method = get(SAKURA, CHECKOUT);

		assertThat(unknown.status()).isEqualTo(404);
		assertThat(unknown.message()).isEqualTo("Not Found.");
		assertThat(method.status()).isEqualTo(405);
	}

	private String startPaying(String provider) {
		String url = post(provider, CHECKOUT).body().get("checkoutUrl").asString();
		return url.substring(url.lastIndexOf('/') + 1);
	}

	private void pay(String provider) {
		String session = startPaying(provider);
		STRIPE.pay(session, CLOCK.instant());
		assertThat(result(provider, session).body().get("status").asString()).isEqualTo("PAID");
	}

	private String status(String provider) {
		return get(provider, PARTNER_NETWORK).body().get("status").asString();
	}

	private Answer result(String provider, String session) {
		return get(provider, "/api/subscriptions/checkouts/" + session);
	}

	private Answer get(String provider, String path) {
		return call(request(path).header("Authorization", "Bearer " + TestTokens.of(provider)).GET());
	}

	private Answer post(String provider, String path) {
		return call(request(path).header("Authorization", "Bearer " + TestTokens.of(provider))
				.POST(HttpRequest.BodyPublishers.noBody()));
	}

	private HttpRequest.Builder request(String path) {
		return HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).timeout(Duration.ofSeconds(20));
	}

	private Answer call(HttpRequest.Builder request) {
		try {
			var response = http.send(request.build(), HttpResponse.BodyHandlers.ofString());
			return new Answer(response.statusCode(), json.readTree(response.body()));
		} catch (IOException | InterruptedException exception) {
			throw new IllegalStateException(exception);
		}
	}

	private static List<Answer> atOnce(int times, Callable<Answer> call) throws Exception {
		try (var threads = Executors.newFixedThreadPool(times)) {
			List<Answer> answers = new ArrayList<>();
			for (Future<Answer> future : threads.invokeAll(Collections.nCopies(times, call))) {
				answers.add(future.get());
			}
			return answers;
		}
	}

	private static StripeStandIn standIn() {
		try {
			return new StripeStandIn();
		} catch (IOException exception) {
			throw new IllegalStateException(exception);
		}
	}

	private record Answer(int status, JsonNode body) {
		String message() {
			return body.get("message").asString();
		}
	}

	private static class MovableClock extends Clock {
		private volatile Instant now = Instant.EPOCH;

		void set(String instant) {
			now = Instant.parse(instant);
		}

		@Override
		public Instant instant() {
			return now;
		}

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return this;
		}
	}
}
