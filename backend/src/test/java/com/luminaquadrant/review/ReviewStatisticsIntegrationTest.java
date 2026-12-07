package com.luminaquadrant.review;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.luminaquadrant.auth.OwnerAccountInitializer;
import com.luminaquadrant.auth.UserEntity;
import com.luminaquadrant.auth.UserMapper;
import com.luminaquadrant.focus.FocusSessionMapper;
import com.luminaquadrant.restday.RestDayMapper;
import com.luminaquadrant.task.TaskMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest(properties = {"spring.flyway.enabled=false", "management.health.db.enabled=false"})
@AutoConfigureMockMvc
class ReviewStatisticsIntegrationTest {

  @Autowired private MockMvc mockMvc;
  @Autowired private PasswordEncoder passwordEncoder;
  @MockitoBean private DataSource dataSource;
  @MockitoBean private OwnerAccountInitializer ownerAccountInitializer;
  @MockitoBean private UserMapper userMapper;
  @MockitoBean private TaskMapper taskMapper;
  @MockitoBean private DailyReviewMapper reviewMapper;
  @MockitoBean private FocusSessionMapper focusSessionMapper;
  @MockitoBean private WeeklyReviewMapper weeklyReviewMapper;
  @MockitoBean private RestDayMapper restDayMapper;

  @BeforeEach
  void setUp() {
    UserEntity user = new UserEntity();
    user.setId(7L);
    user.setUsername("owner");
    user.setPasswordHash(passwordEncoder.encode("correct-password"));
    when(userMapper.selectOne(any())).thenReturn(user);
    when(taskMapper.selectList(any())).thenReturn(List.of());
    when(reviewMapper.selectList(any())).thenReturn(List.of());
    when(focusSessionMapper.selectList(any())).thenReturn(List.of());
    when(restDayMapper.selectList(any())).thenReturn(List.of());
  }

  @Test
  void endpointsRequireAuthentication() throws Exception {
    mockMvc.perform(get("/api/reviews/2026-10-28")).andExpect(status().isUnauthorized());
    mockMvc.perform(get("/api/statistics/trends")).andExpect(status().isUnauthorized());
  }

  @Test
  void missingReviewReturnsEmptyStatistics() throws Exception {
    when(reviewMapper.selectOne(any())).thenReturn(null);

    mockMvc
        .perform(get("/api/reviews/2026-10-28").session(login()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.date").value("2026-10-28"))
        .andExpect(jsonPath("$.exists").value(false))
        .andExpect(jsonPath("$.statistics.plannedCount").value(0))
        .andExpect(jsonPath("$.statistics.completionRate").doesNotExist());
  }

  @Test
  void putCreatesReview() throws Exception {
    DailyReviewEntity saved = new DailyReviewEntity();
    saved.setId(1L);
    saved.setUserId(7L);
    saved.setReviewDate(java.time.LocalDate.of(2026, 10, 28));
    saved.setWentWell("Good work");
    when(reviewMapper.selectOne(any())).thenReturn(null, saved);
    when(reviewMapper.insert(any(DailyReviewEntity.class))).thenReturn(1);

    mockMvc
        .perform(
            put("/api/reviews/2026-10-28")
                .session(login())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"wentWell\":\"  Good work  \",\"obstacles\":null,\"tomorrowImprovement\":null}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.exists").value(true))
        .andExpect(jsonPath("$.wentWell").value("Good work"));
  }

  @Test
  void trendsReturnSevenAndThirtyCompleteDays() throws Exception {
    MockHttpSession session = login();

    mockMvc
        .perform(get("/api/statistics/trends?days=7").session(session))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.days").value(7))
        .andExpect(jsonPath("$.startDate").value("2026-10-22"))
        .andExpect(jsonPath("$.endDate").value("2026-10-28"))
        .andExpect(jsonPath("$.items.length()").value(7))
        .andExpect(jsonPath("$.items[0].reviewed").value(false));

    mockMvc
        .perform(get("/api/statistics/trends?days=30").session(session))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items.length()").value(30));
  }

  @Test
  void invalidDatesAndTrendWindowsReturnBadRequest() throws Exception {
    MockHttpSession session = login();

    mockMvc
        .perform(get("/api/statistics/trends?days=8").session(session))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("INVALID_TREND_DAYS"));
    mockMvc
        .perform(get("/api/reviews/not-a-date").session(session))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
  }

  private MockHttpSession login() throws Exception {
    MvcResult result =
        mockMvc
            .perform(
                post("/api/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"username\":\"owner\",\"password\":\"correct-password\"}"))
            .andExpect(status().isOk())
            .andReturn();
    return (MockHttpSession) result.getRequest().getSession(false);
  }

  @TestConfiguration
  static class FixedClockConfiguration {
    @Bean
    @Primary
    Clock fixedClock() {
      return Clock.fixed(Instant.parse("2026-10-27T16:30:00Z"), ZoneOffset.UTC);
    }
  }
}
