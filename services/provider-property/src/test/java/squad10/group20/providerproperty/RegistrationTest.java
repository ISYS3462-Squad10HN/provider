package squad10.group20.providerproperty;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.cloud.client.CommonsClientAutoConfiguration;
import org.springframework.cloud.client.serviceregistry.AutoServiceRegistrationAutoConfiguration;
import org.springframework.cloud.client.serviceregistry.ServiceRegistryAutoConfiguration;
import org.springframework.cloud.commons.util.UtilAutoConfiguration;
import org.springframework.cloud.netflix.eureka.EurekaClientAutoConfiguration;
import org.springframework.cloud.netflix.eureka.config.DiscoveryClientOptionalArgsConfiguration;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Configuration;

/** With this service's own settings, against a stand-in for the registry (services/discovery). */
class RegistrationTest {
	private record Call(String method, String path, String authorization, String body) {
	}

	private final LinkedBlockingQueue<Call> calls = new LinkedBlockingQueue<>();
	private HttpServer registry;

	@Configuration
	@ImportAutoConfiguration({UtilAutoConfiguration.class, CommonsClientAutoConfiguration.class,
			ServiceRegistryAutoConfiguration.class, AutoServiceRegistrationAutoConfiguration.class,
			DiscoveryClientOptionalArgsConfiguration.class, EurekaClientAutoConfiguration.class})
	static class OnlyTheRegistration {
	}

	@BeforeEach
	void startRegistry() throws Exception {
		registry = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
		registry.createContext("/", exchange -> {
			calls.add(new Call(exchange.getRequestMethod(), exchange.getRequestURI().getPath(),
					exchange.getRequestHeaders().getFirst("Authorization"),
					new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8)));
			exchange.sendResponseHeaders(204, -1);
			exchange.close();
		});
		registry.start();
	}

	@AfterEach
	void stopRegistry() {
		registry.stop(0);
	}

	private ConfigurableApplicationContext start(String... settings) {
		return new SpringApplicationBuilder(OnlyTheRegistration.class).web(WebApplicationType.NONE)
				.properties("EUREKA_HOST=127.0.0.1:" + registry.getAddress().getPort(),
						"spring.docker.compose.enabled=false")
				.properties(settings).run();
	}

	@Test
	void registersUnderTheNameAndPortTheGatewayLooksFor() throws Exception {
		try (var service = start("EUREKA_ENABLED=true", "EUREKA_PASSWORD=secret")) {
			Call call = calls.poll(20, TimeUnit.SECONDS);
			assertEquals("POST", call.method());
			assertEquals("/eureka/apps/PROVIDER-PROPERTY", call.path());
			assertEquals("Basic " + Base64.getEncoder().encodeToString("roomscanner:secret".getBytes(StandardCharsets.UTF_8)),
					call.authorization());
			assertTrue(call.body().contains("\"vipAddress\":\"provider-property\""), call.body());
			assertTrue(call.body().contains("8082"), call.body());
		}
	}

	@Test
	void runsWithoutARegistryUnlessToldTo() throws Exception {
		try (var service = start()) {
			assertTrue(service.isActive());
			assertNull(calls.poll(2, TimeUnit.SECONDS));
		}
	}
}
