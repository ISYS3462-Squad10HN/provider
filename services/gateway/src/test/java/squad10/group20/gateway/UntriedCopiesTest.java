package squad10.group20.gateway;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.springframework.cloud.client.DefaultServiceInstance;
import org.springframework.cloud.client.ServiceInstance;
import org.springframework.cloud.client.loadbalancer.DefaultRequest;
import org.springframework.cloud.client.loadbalancer.DefaultResponse;
import org.springframework.cloud.client.loadbalancer.RequestData;
import org.springframework.cloud.client.loadbalancer.RequestDataContext;
import org.springframework.cloud.gateway.support.ServerWebExchangeUtils;
import org.springframework.cloud.loadbalancer.core.ServiceInstanceListSupplier;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.util.LinkedMultiValueMap;
import reactor.core.publisher.Flux;

class UntriedCopiesTest {
	private final List<ServiceInstance> all = new ArrayList<>(Stream.of("a", "b", "c").map(UntriedCopiesTest::copy).toList());
	private final UntriedCopies copies = new UntriedCopies(new ServiceInstanceListSupplier() {
		@Override
		public String getServiceId() {
			return "provider-booking";
		}

		@Override
		public Flux<List<ServiceInstance>> get() {
			return Flux.just(all);
		}
	});

	private static ServiceInstance copy(String host) {
		return new DefaultServiceInstance(host, "provider-booking", host, 8083, false);
	}

	private List<String> choiceOf(Map<String, Object> request) {
		var data = new RequestData(HttpMethod.POST, URI.create("/api/bookings/1/approval"), new HttpHeaders(),
				new LinkedMultiValueMap<>(), request);
		return copies.get(new DefaultRequest<>(new RequestDataContext(data))).blockFirst().stream()
				.map(ServiceInstance::getHost).toList();
	}

	private static void wentTo(Map<String, Object> request, String host) {
		request.put(ServerWebExchangeUtils.GATEWAY_LOADBALANCER_RESPONSE_ATTR, new DefaultResponse(copy(host)));
	}

	@Test
	void everyRetryGetsACopyThatWasNotTriedYet() {
		var request = new HashMap<String, Object>();
		assertThat(choiceOf(request)).containsExactly("a", "b", "c");
		wentTo(request, "b");
		assertThat(choiceOf(request)).containsExactly("a", "c");
		wentTo(request, "a");
		assertThat(choiceOf(request)).containsExactly("c");
		assertThat(choiceOf(new HashMap<>())).as("another request").containsExactly("a", "b", "c");
	}

	@Test
	void theOnlyCopyIsTriedAgain() {
		all.removeIf(copy -> !copy.getHost().equals("a"));
		var request = new HashMap<String, Object>();
		wentTo(request, "a");
		assertThat(choiceOf(request)).containsExactly("a");
	}
}
