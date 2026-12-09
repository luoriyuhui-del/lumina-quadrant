package com.luminaquadrant.config;

import com.luminaquadrant.ai.AiProperties;
import com.luminaquadrant.auth.AuthCookieService;
import com.luminaquadrant.auth.AuthTokenService;
import com.luminaquadrant.auth.BearerTokenAuthenticationFilter;
import com.luminaquadrant.auth.OwnerProperties;
import com.luminaquadrant.auth.OwnerUserDetailsService;
import com.luminaquadrant.auth.UserMapper;
import com.luminaquadrant.common.api.ApiErrorWriter;
import com.luminaquadrant.common.api.ErrorCode;
import com.luminaquadrant.common.api.TraceIdFilter;
import com.luminaquadrant.sync.SyncClientContext;
import jakarta.servlet.DispatcherType;
import java.util.List;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
@EnableConfigurationProperties({
  OwnerProperties.class,
  AiProperties.class,
  RedisProperties.class,
  SecurityProperties.class
})
public class SecurityConfig {

  @Bean
  PasswordEncoder passwordEncoder() {
    return new BCryptPasswordEncoder();
  }

  @Bean
  AuthenticationManager authenticationManager(
      OwnerUserDetailsService userDetailsService, PasswordEncoder passwordEncoder) {
    DaoAuthenticationProvider provider = new DaoAuthenticationProvider(userDetailsService);
    provider.setPasswordEncoder(passwordEncoder);
    return new ProviderManager(provider);
  }

  @Bean
  CorsConfigurationSource corsConfigurationSource(SecurityProperties securityProperties) {
    CorsConfiguration config = new CorsConfiguration();
    config.setAllowedOrigins(securityProperties.resolvedCorsAllowedOrigins());
    config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
    config.setAllowedHeaders(
        List.of(
            "Authorization",
            "Content-Type",
            "Accept",
            "X-Lumina-Client-Id",
            AuthCookieService.CLIENT_TYPE_HEADER,
            "Idempotency-Key",
            TraceIdFilter.HEADER_NAME,
            "Last-Event-ID"));
    config.setExposedHeaders(List.of(TraceIdFilter.HEADER_NAME));
    config.setAllowCredentials(true);
    UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/**", config);
    return source;
  }

  @Bean
  SecurityFilterChain securityFilterChain(
      HttpSecurity http,
      ApiErrorWriter errorWriter,
      SecurityProperties securityProperties,
      AuthTokenService tokenService,
      UserMapper userMapper)
      throws Exception {
    TraceIdFilter traceIdFilter = new TraceIdFilter();
    SameOriginWriteFilter sameOriginFilter =
        new SameOriginWriteFilter(securityProperties, errorWriter);
    BearerTokenAuthenticationFilter bearerFilter =
        new BearerTokenAuthenticationFilter(tokenService, userMapper);
    SyncClientContext syncClientContext = new SyncClientContext();

    http.cors(Customizer.withDefaults())
        .csrf(csrf -> csrf.disable())
        .sessionManagement(
            session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .addFilterBefore(traceIdFilter, UsernamePasswordAuthenticationFilter.class)
        .addFilterBefore(syncClientContext, UsernamePasswordAuthenticationFilter.class)
        .addFilterBefore(sameOriginFilter, UsernamePasswordAuthenticationFilter.class)
        .addFilterBefore(bearerFilter, UsernamePasswordAuthenticationFilter.class)
        .authorizeHttpRequests(
            authorize ->
                authorize
                    .dispatcherTypeMatchers(DispatcherType.ASYNC, DispatcherType.ERROR)
                    .permitAll()
                    .requestMatchers(HttpMethod.OPTIONS, "/**")
                    .permitAll()
                    .requestMatchers(
                        "/actuator/health",
                        "/api/auth/login",
                        "/api/auth/register",
                        "/api/auth/demo")
                    .permitAll()
                    .anyRequest()
                    .authenticated())
        .exceptionHandling(
            exceptions ->
                exceptions
                    .authenticationEntryPoint(
                        (request, response, exception) ->
                            errorWriter.write(response, ErrorCode.UNAUTHORIZED))
                    .accessDeniedHandler(
                        (request, response, exception) ->
                            errorWriter.write(response, ErrorCode.FORBIDDEN)))
        .logout(logout -> logout.disable());
    return http.build();
  }
}
