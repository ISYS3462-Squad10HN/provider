package squad10.group20.gateway;

import java.time.Duration;

import org.springframework.cloud.circuitbreaker.resilience4j.ReactiveResilience4JCircuitBreakerFactory;
import org.springframework.cloud.client.circuitbreaker.Customizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig;
import io.github.resilience4j.timelimiter.TimeLimiterConfig;

/**
 * Sign-in when the whole account service is down (BE-U08). After five failures in a row callers get their answer at
 * once instead of waiting for a dead service. Every ten seconds two requests go through as a test, and when they
 * work everyone gets through again. Only a service that can't be reached or doesn't answer counts: when just one
 * country's database is down, account answers 503 itself and the other country must keep working.
 */
@Configuration
class SignInBreaker {
	static final String NAME = "account-sign-in";

	@Bean
	Customizer<ReactiveResilience4JCircuitBreakerFactory> signInCircuitBreaker() {
		return factory -> factory.configure(builder -> builder
				.circuitBreakerConfig(CircuitBreakerConfig.custom()
						.slidingWindowSize(5)
						.minimumNumberOfCalls(5)
						.failureRateThreshold(100)
						.waitDurationInOpenState(Duration.ofSeconds(10))
						.permittedNumberOfCallsInHalfOpenState(2)
						.build())
				// Longer than the route's response-timeout, which gives the clearer answer.
				.timeLimiterConfig(TimeLimiterConfig.custom().timeoutDuration(Duration.ofSeconds(20)).build()), NAME);
	}
}
