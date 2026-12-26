package squad10.group20.discovery;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Base64;

import org.junit.jupiter.api.Test;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "EUREKA_PASSWORD=secret")
class RegistryAccessTest {
	private static final String INSTANCE = """
			{"instance":{"instanceId":"a:1","app":"INTRUDER","hostName":"127.0.0.1","ipAddr":"127.0.0.1",
			"vipAddress":"intruder","status":"UP","port":{"$":9999,"@enabled":"true"},
			"dataCenterInfo":{"@class":"com.netflix.appinfo.InstanceInfo$DefaultDataCenterInfo","name":"MyOwn"}}}""";

	@LocalServerPort
	int port;

	@Test
	void onlyServicesWithThePasswordRegisterAndRead() throws Exception {
		for (String password : new String[] {null, "wrong", ""}) {
			assertThat(send("POST", "/eureka/apps/INTRUDER", password).statusCode()).isEqualTo(401);
			assertThat(send("GET", "/eureka/apps", password).statusCode()).isEqualTo(401);
			assertThat(send("GET", "/", password).statusCode()).isEqualTo(401);
		}
		assertThat(send("GET", "/eureka/apps", "secret").body()).doesNotContain("INTRUDER");

		assertThat(send("POST", "/eureka/apps/INTRUDER", "secret").statusCode()).isEqualTo(204);
		assertThat(send("GET", "/eureka/apps/INTRUDER", "secret").body()).contains("INTRUDER");
	}

	@Test
	void healthIsOpen() throws Exception {
		assertThat(send("GET", "/actuator/health", null).statusCode()).isEqualTo(200);
		assertThat(send("GET", "/actuator/env", null).statusCode()).isEqualTo(401);
	}

	@Test
	void doesNotStartWithoutAPassword() {
		assertThatThrownBy(() -> SpringApplication.run(DiscoveryApplication.class, "--server.port=0").close())
				.hasStackTraceContaining("EUREKA_PASSWORD");
	}

	private HttpResponse<String> send(String method, String path, String password) throws Exception {
		HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
				.header("Content-Type", "application/json").header("Accept", "application/json")
				.method(method, HttpRequest.BodyPublishers.ofString(method.equals("POST") ? INSTANCE : ""));
		if (password != null) {
			request.header("Authorization",
					"Basic " + Base64.getEncoder().encodeToString(("roomscanner:" + password).getBytes()));
		}
		return HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofString());
	}
}
