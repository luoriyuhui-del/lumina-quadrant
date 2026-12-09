package com.luminaquadrant.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(properties = {"spring.flyway.enabled=false", "management.health.db.enabled=false"})
@AutoConfigureMockMvc
class BearerTokenAuthTest {

  private static final ObjectMapper MAPPER = new ObjectMapper();

  @Autowired private MockMvc mockMvc;
  @Autowired private PasswordEncoder passwordEncoder;
  @MockitoBean private DataSource dataSource;
  @MockitoBean private OwnerAccountInitializer ownerAccountInitializer;
  @MockitoBean private UserMapper userMapper;

  private UserEntity owner;

  @BeforeEach
  void setUp() {
    owner = new UserEntity();
    owner.setId(7L);
    owner.setUsername("owner");
    owner.setDisplayName("Owner");
    owner.setPasswordHash(passwordEncoder.encode("correct-password"));
    owner.setDemo(false);
    when(userMapper.selectOne(any())).thenReturn(owner);
    when(userMapper.selectById(7L)).thenReturn(owner);
  }

  @Test
  void loginIssuesBearerTokenThatAuthenticatesWithoutCookieAndRevokesOnLogout() throws Exception {
    MvcResult loginResult =
        mockMvc
            .perform(
                post("/api/auth/login")
                    .header(AuthCookieService.CLIENT_TYPE_HEADER, "miniprogram")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"username\":\"owner\",\"password\":\"correct-password\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.code").value(200))
            .andExpect(jsonPath("$.data.token").isNotEmpty())
            .andReturn();

    String token =
        MAPPER
            .readTree(loginResult.getResponse().getContentAsString())
            .path("data")
            .path("token")
            .asString();
    assertThat(token).isNotBlank();

    // 不带 Session Cookie，仅凭 Authorization: Bearer 访问受保护接口
    mockMvc
        .perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.code").value(200))
        .andExpect(jsonPath("$.data.username").value("owner"));

    // 登出后吊销 Token
    mockMvc
        .perform(post("/api/auth/logout").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
        .andExpect(status().isNoContent());

    mockMvc
        .perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
        .andExpect(status().isUnauthorized());
  }
}
