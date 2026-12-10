package com.luminaquadrant.task;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.luminaquadrant.auth.OwnerAccountInitializer;
import com.luminaquadrant.auth.TestAuthCookieHelper;
import com.luminaquadrant.auth.UserEntity;
import com.luminaquadrant.auth.UserMapper;
import jakarta.servlet.http.Cookie;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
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
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.PlatformTransactionManager;

@SpringBootTest(properties = {"spring.flyway.enabled=false", "management.health.db.enabled=false"})
@AutoConfigureMockMvc
class TaskIntegrationTest {

  @Autowired private MockMvc mockMvc;
  @Autowired private PasswordEncoder passwordEncoder;
  @MockitoBean private DataSource dataSource;
  @MockitoBean private PlatformTransactionManager transactionManager;
  @MockitoBean private OwnerAccountInitializer ownerAccountInitializer;
  @MockitoBean private UserMapper userMapper;
  @MockitoBean private TaskMapper taskMapper;
  private TaskEntity existing;

  @org.junit.jupiter.api.BeforeAll
  static void initializeTableInfo() {
    com.baomidou.mybatisplus.core.metadata.TableInfoHelper.initTableInfo(
        new org.apache.ibatis.builder.MapperBuilderAssistant(
            new com.baomidou.mybatisplus.core.MybatisConfiguration(), ""),
        TaskEntity.class);
  }

  @BeforeEach
  void setUp() {
    UserEntity user = new UserEntity();
    user.setId(7L);
    user.setUsername("owner");
    user.setPasswordHash(passwordEncoder.encode("correct-password"));
    when(userMapper.selectOne(any())).thenReturn(user);

    existing = new TaskEntity();
    existing.setId(42L);
    existing.setUserId(7L);
    existing.setTitle("Existing task");
    existing.setImportant(true);
    existing.setUrgent(false);
    existing.setStatus(TaskStatus.TODO);
    existing.setPlannedDate(LocalDate.of(2026, 10, 28));
    existing.setCreatedAt(Instant.parse("2026-10-27T16:30:00Z"));
    existing.setUpdatedAt(Instant.parse("2026-10-27T16:30:00Z"));
  }

  @Test
  void tasksRequireAuthentication() throws Exception {
    mockMvc
        .perform(get("/api/tasks"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value(401));
  }

  @Test
  void createsAndListsTasksWithQuadrant() throws Exception {
    Cookie authCookie = loginCookie();
    when(taskMapper.insert(any(TaskEntity.class)))
        .thenAnswer(
            invocation -> {
              TaskEntity task = invocation.getArgument(0);
              task.setId(43L);
              task.setCreatedAt(Instant.parse("2026-10-27T16:30:00Z"));
              task.setUpdatedAt(Instant.parse("2026-10-27T16:30:00Z"));
              return 1;
            });
    when(taskMapper.selectList(any())).thenReturn(new ArrayList<>(List.of(existing)));

    mockMvc
        .perform(
            post("/api/tasks")
                .cookie(authCookie)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"title\":\"  New task  \",\"notes\":null,\"important\":true,\"urgent\":true,\"plannedDate\":null}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.code").value(200))
        .andExpect(jsonPath("$.data.id").value(43))
        .andExpect(jsonPath("$.data.title").value("New task"))
        .andExpect(jsonPath("$.data.status").value("TODO"))
        .andExpect(jsonPath("$.data.quadrant").value("Q1"));

    mockMvc
        .perform(get("/api/tasks").cookie(authCookie).param("quadrant", "Q2"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data[0].id").value(42))
        .andExpect(jsonPath("$.data[0].quadrant").value("Q2"));
  }

  @Test
  void updatesAndDeletesOwnedTask() throws Exception {
    Cookie authCookie = loginCookie();
    when(taskMapper.selectOne(any())).thenReturn(existing);
    when(taskMapper.update(any(), any())).thenReturn(1);
    when(taskMapper.delete(any())).thenReturn(1);

    mockMvc
        .perform(
            patch("/api/tasks/42")
                .cookie(authCookie)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"notes\":null,\"plannedDate\":null,\"urgent\":true}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.id").value(42));

    mockMvc.perform(delete("/api/tasks/42").cookie(authCookie)).andExpect(status().isNoContent());
  }

  @Test
  void returnsValidationErrorsAndNotFound() throws Exception {
    Cookie authCookie = loginCookie();

    mockMvc
        .perform(
            post("/api/tasks")
                .cookie(authCookie)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\" \",\"important\":null,\"urgent\":true}"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value(400))
        .andExpect(jsonPath("$.details.title").exists())
        .andExpect(jsonPath("$.details.important").exists());

    mockMvc
        .perform(get("/api/tasks").cookie(authCookie).param("quadrant", "INVALID"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value(400));

    when(taskMapper.selectOne(any())).thenReturn(null);
    mockMvc
        .perform(get("/api/tasks/999").cookie(authCookie))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value(404));
  }

  @Test
  void executesActionsAndRejectsInvalidState() throws Exception {
    Cookie authCookie = loginCookie();
    when(taskMapper.selectOne(any())).thenReturn(existing);
    when(taskMapper.update(any(), any())).thenReturn(1);

    mockMvc
        .perform(post("/api/tasks/42/start").cookie(authCookie))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.id").value(42));

    existing.setStatus(TaskStatus.COMPLETED);
    mockMvc
        .perform(post("/api/tasks/42/complete").cookie(authCookie))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value(409));

    when(taskMapper.selectList(any())).thenReturn(List.of());
    mockMvc
        .perform(post("/api/tasks/recurring/roll").cookie(authCookie))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.code").value(200))
        .andExpect(jsonPath("$.data.spawned").value(0));
  }

  @Test
  void createsAndReturnsCompleteTaskDetails() throws Exception {
    Cookie authCookie = loginCookie();
    when(taskMapper.insert(any(TaskEntity.class)))
        .thenAnswer(
            invocation -> {
              TaskEntity task = invocation.getArgument(0);
              task.setId(43L);
              task.setCreatedAt(Instant.parse("2026-10-27T16:30:00Z"));
              task.setUpdatedAt(Instant.parse("2026-10-27T16:30:00Z"));
              return 1;
            });
    when(taskMapper.selectList(any())).thenReturn(new ArrayList<>());

    mockMvc
        .perform(
            post("/api/tasks")
                .cookie(authCookie)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"title\":\"Full\",\"notes\":null,\"important\":true,\"urgent\":false,"
                        + "\"repeat\":{\"freq\":\"weekly\",\"rrule\":null},"
                        + "\"subtasks\":[{\"id\":null,\"title\":\"Step\",\"done\":false,\"order\":0}],"
                        + "\"estimateMinutes\":45,\"reminder\":{\"preset\":\"30m\"},"
                        + "\"due\":{\"preset\":\"exact\",\"date\":\"2026-10-29\",\"at\":\"12:00\"},"
                        + "\"tags\":[\"笔记\"],\"dependsOn\":[]}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.data.repeat.freq").value("weekly"))
        .andExpect(jsonPath("$.data.subtasks[0].id").isNotEmpty())
        .andExpect(jsonPath("$.data.estimateMinutes").value(45))
        .andExpect(jsonPath("$.data.reminder.minutesBefore").value(30))
        .andExpect(jsonPath("$.data.reminder.notifyAt").value("2026-10-29T03:30:00Z"))
        .andExpect(jsonPath("$.data.due.at").value("12:00"))
        .andExpect(jsonPath("$.data.tags[0]").value("笔记"))
        .andExpect(jsonPath("$.data.order").value(1024));
  }

  @Test
  void batchCreatesTasksAndReturnsNonNullIds() throws Exception {
    Cookie authCookie = loginCookie();
    when(taskMapper.selectList(any())).thenReturn(List.of());
    when(taskMapper.insertBatch(any()))
        .thenAnswer(
            invocation -> {
              @SuppressWarnings("unchecked")
              List<TaskEntity> items = invocation.getArgument(0);
              long nextId = 200L;
              for (TaskEntity item : items) {
                item.setId(nextId++);
                item.setCreatedAt(Instant.parse("2026-10-27T16:30:00Z"));
                item.setUpdatedAt(Instant.parse("2026-10-27T16:30:00Z"));
              }
              return items.size();
            });

    mockMvc
        .perform(
            post("/api/tasks/batch")
                .cookie(authCookie)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"items\":["
                        + "{\"title\":\"Batch item one\",\"important\":true,\"urgent\":true},"
                        + "{\"title\":\"Batch item two\",\"important\":true,\"urgent\":false}"
                        + "]}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.code").value(200))
        .andExpect(jsonPath("$.data[0].id").value(200))
        .andExpect(jsonPath("$.data[1].id").value(201));
  }

  private Cookie loginCookie() throws Exception {
    MvcResult result =
        mockMvc
            .perform(
                post("/api/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"username\":\"owner\",\"password\":\"correct-password\"}"))
            .andExpect(status().isOk())
            .andReturn();
    return TestAuthCookieHelper.extractAccessCookie(result);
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
