package squad10.group20.account.config;

import squad10.group20.account.controller.BearerJweFilter;
import squad10.group20.account.controller.SsoAuthenticationFailureHandler;
import squad10.group20.account.controller.SsoAuthenticationSuccessHandler;
import squad10.group20.account.service.InvalidCredentialsException;

import java.util.List;
import org.springframework.beans.factory.annotation.Qualifier;

import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.servlet.HandlerExceptionResolver;

import jakarta.servlet.DispatcherType;

@Configuration
public class AccountSecurityConfiguration {
	@Bean
	PasswordEncoder passwordEncoder() {
		return Pbkdf2PasswordEncoder.defaultsForSpringSecurity_v5_8();
	}

	@Bean
	FilterRegistrationBean<BearerJweFilter> bearerJweFilterRegistration(BearerJweFilter filter) {
		FilterRegistrationBean<BearerJweFilter> registration = new FilterRegistrationBean<>(filter);
		registration.setEnabled(false);
		return registration;
	}

	@Bean
	CorsConfigurationSource corsConfigurationSource(AccountProperties properties) {
		if (properties.getFrontendOrigin() == null || properties.getFrontendOrigin().isBlank()) {
			throw new IllegalStateException("ACCOUNT_FRONTEND_ORIGIN must be configured");
		}
		CorsConfiguration configuration = new CorsConfiguration();
		configuration.setAllowedOrigins(List.of(properties.getFrontendOrigin()));
		configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "OPTIONS"));
		configuration.setAllowedHeaders(List.of("Authorization", "Content-Type"));
		configuration.setAllowCredentials(true);
		UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
		source.registerCorsConfiguration("/**", configuration);
		return source;
	}

	@Bean
	SecurityFilterChain securityFilterChain(
			HttpSecurity http,
			BearerJweFilter accessTokenFilter,
			SsoAuthenticationSuccessHandler successHandler,
			SsoAuthenticationFailureHandler failureHandler,
			CorsConfigurationSource corsConfigurationSource,
			@Qualifier("handlerExceptionResolver") HandlerExceptionResolver errors) throws Exception {
		http
				.csrf(csrf -> csrf.disable())
				.cors(cors -> cors.configurationSource(corsConfigurationSource))
				.authorizeHttpRequests(authorize -> authorize
						// The error page of a failed request. Refusing it would turn every 500 into a 401.
						.dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
						.requestMatchers("/api/auth/**", "/api/provider-logos/**",
								"/oauth2/**", "/login/oauth2/**", "/actuator/health").permitAll()
						.anyRequest().authenticated())
				.oauth2Login(oauth -> oauth
						.successHandler(successHandler)
						.failureHandler(failureHandler))
				.sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.IF_REQUIRED))
				.exceptionHandling(exception -> exception.authenticationEntryPoint(
						(request, response, cause) -> {
							var invalid = new InvalidCredentialsException();
							if (errors.resolveException(request, response, null, invalid) == null) throw invalid;
						}))
				.addFilterBefore(accessTokenFilter, UsernamePasswordAuthenticationFilter.class);
		return http.build();
	}
}
