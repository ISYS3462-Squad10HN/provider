package squad10.group20.providerproperty.config;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.net.http.HttpClient;
import java.time.Duration;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.cors.CorsUtils;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class ProviderAccess implements WebMvcConfigurer, HandlerInterceptor {
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Provider(String id, String companyName, String role, String category, String logoUrl) {}

    private final RestClient account;
    private final String frontendOrigin;

    public ProviderAccess(@Value("${property.account-url}") String accountUrl,
                          @Value("${property.frontend-origin}") String frontendOrigin) {
        this.frontendOrigin = frontendOrigin;
        var client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
        var factory = new JdkClientHttpRequestFactory(client);
        factory.setReadTimeout(Duration.ofSeconds(5));
        account = RestClient.builder().baseUrl(accountUrl).requestFactory(factory).build();
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/api/catalogue/**").allowedOrigins(frontendOrigin)
                .allowedMethods("GET", "POST", "PUT", "DELETE", "OPTIONS")
                .allowedHeaders("Authorization", "Content-Type");
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this).addPathPatterns("/api/catalogue/**", "/api/cities", "/api/search/rooms", "/api/search/ratings", "/api/search/providers/**", "/api/branches", "/api/branches/**", "/api/rooms/archived");
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (CorsUtils.isPreFlightRequest(request)) return true;
        String authorization = request.getHeader("Authorization");
        if (authorization == null || !authorization.startsWith("Bearer ") || authorization.length() <= 7) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "A valid provider token is required.");
        }
        try {
            Provider provider = account.get().uri("/api/providers/me")
                    .header("Authorization", authorization).retrieve().body(Provider.class);
            if (provider == null || provider.id() == null || provider.id().isBlank()
                    || !"PROVIDER_RECEPTIONIST".equals(provider.role())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Provider access is required.");
            }
            request.setAttribute("catalogueProvider", provider);
            return true;
        } catch (RestClientResponseException exception) {
            if (exception.getStatusCode().value() == 401 || exception.getStatusCode().value() == 403) {
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "A valid provider token is required.");
            }
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Account service unavailable.");
        } catch (RestClientException exception) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Account service unavailable.");
        }
    }
}
