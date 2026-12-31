package squad10.group20.gateway;

import java.net.URI;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.cloud.client.ServiceInstance;
import org.springframework.cloud.client.loadbalancer.Request;
import org.springframework.cloud.client.loadbalancer.RequestDataContext;
import org.springframework.cloud.client.loadbalancer.Response;
import org.springframework.cloud.gateway.support.ServerWebExchangeUtils;
import org.springframework.cloud.loadbalancer.core.DelegatingServiceInstanceListSupplier;
import org.springframework.cloud.loadbalancer.core.ServiceInstanceListSupplier;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import reactor.core.publisher.Flux;

/**
 * Leaves out the copies of a service that this request already tried. Copies are given out in turn over all requests
 * together, so without this a retry can get the stopped copy again, however often it tries.
 */
class UntriedCopies extends DelegatingServiceInstanceListSupplier {
	private static final String TRIED = UntriedCopies.class.getName();

	/** For every service. Not a @Configuration: each service's load balancer makes its own. */
	static class Settings {
		@Bean
		ServiceInstanceListSupplier copies(ConfigurableApplicationContext context) {
			// Around the cached list, which is the same for every request.
			return new UntriedCopies(ServiceInstanceListSupplier.builder().withDiscoveryClient().withCaching().build(context));
		}
	}

	UntriedCopies(ServiceInstanceListSupplier all) {
		super(all);
	}

	@Override
	public Flux<List<ServiceInstance>> get() {
		return delegate.get();
	}

	@Override
	public Flux<List<ServiceInstance>> get(@SuppressWarnings("rawtypes") Request request) {
		if (!(request.getContext() instanceof RequestDataContext context)) {
			return delegate.get(request);
		}
		Set<URI> tried = tried(context.getClientRequest().getAttributes());
		return delegate.get(request).map(copies -> {
			List<ServiceInstance> others = copies.stream().filter(copy -> !tried.contains(copy.getUri())).toList();
			// All of them were tried: better one of those again than none.
			return others.isEmpty() ? copies : others;
		});
	}

	/** The gateway keeps the copy of the last try on the request, so it is only there when this is a retry. */
	@SuppressWarnings("unchecked")
	private static Set<URI> tried(Map<String, Object> request) {
		var tried = (Set<URI>) request.computeIfAbsent(TRIED, first -> new HashSet<>());
		if (request.get(ServerWebExchangeUtils.GATEWAY_LOADBALANCER_RESPONSE_ATTR) instanceof Response<?> last
				&& last.getServer() instanceof ServiceInstance copy) {
			tried.add(copy.getUri());
		}
		return tried;
	}
}
