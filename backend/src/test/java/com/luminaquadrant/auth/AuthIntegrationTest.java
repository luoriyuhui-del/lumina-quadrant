package com.luminaquadrant.auth;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.luminaquadrant.common.api.ApiException;
import com.luminaquadrant.common.api.TraceIdFilter;
import jakarta.servlet.http.Cookie;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@SpringBootTest(properties = {"spring.flyway.enabled=false", "management.health.db.enabled=false"})
@AutoConfigureMockMvc
class AuthIntegrationTest {

  @Autowired private MockMvc mockMvc;
  @Autowired private PasswordEncoder passwordEncoder;
  @MockitoBean private DataSource dataSource;
  @MockitoBean private OwnerAccountInitializer ownerAccountInitializer;
  @MockitoBean private UserMapper userMapper;

  @BeforeEach
  void setUpUser() {
    UserEntity user = new UserEntity();
    user.setId(1L);
    user.setUsername("owner");
    user.setPasswordHash(passwordEncoder.encode("correct-password"));
    when(userMapper.selectOne(any())).thenReturn(user);
  }

  @Test
  void healthIsPublicAndProtectedApiRequiresLogin() throws Exception {
    mockMvc.perform(get("/actuator/health")).andExpect(status().isOk());
    mockMvc
        .perform(get("/api/auth/me"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value(401));
  }

  @Test
  void loginRejectsInvalidCredentialsAndValidationErrors() throws Exception {
    mockMvc
        .perform(
            post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"owner\",\"password\":\"wrong\"}"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value(401));

    mockMvc
        .perform(
            post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"\",\"password\":\"\"}"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value(400))
        .andExpect(jsonPath("$.details.username").exists());
  }

  @Test
  void loginMeAndLogoutUseStatelessHttpOnlyCookie() throws Exception {
    MvcResult login =
        mockMvc
            .perform(
                post("/api/auth/login")
                    .header(AuthCookieService.CLIENT_TYPE_HEADER, "web")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"username\":\"owner\",\"password\":\"correct-password\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.code").value(200))
            .andExpect(jsonPath("$.traceId").isNotEmpty())
            .andExpect(jsonPath("$.data.id").value(1))
            .andExpect(jsonPath("$.data.username").value("owner"))
            .andExpect(jsonPath("$.data.token").doesNotExist())
            .andReturn();

    Cookie authCookie = TestAuthCookieHelper.extractAccessCookie(login);
    mockMvc
        .perform(get("/api/auth/me").cookie(authCookie))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.code").value(200))
        .andExpect(jsonPath("$.data.username").value("owner"));

    mockMvc.perform(post("/api/auth/logout").cookie(authCookie)).andExpect(status().isNoContent());
    mockMvc.perform(get("/api/auth/me").cookie(authCookie)).andExpect(status().isUnauthorized());
  }

  @Test
  void globalExceptionHandlerReturnsStandardBusinessErrorEnvelope() throws Exception {
    MvcResult login =
        mockMvc
            .perform(
                post("/api/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"username\":\"owner\",\"password\":\"correct-password\"}"))
            .andReturn();
    Cookie authCookie = TestAuthCookieHelper.extractAccessCookie(login);

    mockMvc
        .perform(
            get("/test/business-error")
                .cookie(authCookie)
                .header(TraceIdFilter.HEADER_NAME, "trace-biz-01"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value(409))
        .andExpect(jsonPath("$.message").value("任务状态不允许此操作"))
        .andExpect(jsonPath("$.traceId").value("trace-biz-01"));
  }

  @TestConfiguration
  static class TestErrorConfiguration {

    @Bean
    TestErrorController testErrorController() {
      return new TestErrorController();
    }
  }

  @RestController
  static class TestErrorController {

    @GetMapping("/test/business-error")
    org.springframework.http.ResponseEntity<String> businessError() {
      throw new ApiException(HttpStatus.CONFLICT, "INVALID_STATE", "任务状态不允许此操作");
    }
  }
}
