package com.luminaquadrant.focus;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.luminaquadrant.common.api.ApiException;
import com.luminaquadrant.sync.SyncEventHub;
import com.luminaquadrant.task.TaskEntity;
import com.luminaquadrant.task.TaskMapper;
import com.luminaquadrant.task.TaskService;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class FocusSessionService {

  private static final Set<String> ALLOWED_MODES = Set.of("warmup", "focus", "long");
  private static final Set<Integer> ALLOWED_DAYS = Set.of(7, 30, 90, 180, 365);

  private final FocusSessionMapper focusSessionMapper;
  private final TaskMapper taskMapper;
  private final Clock clock;
  private final SyncEventHub syncEventHub;

  @Autowired
  public FocusSessionService(
      FocusSessionMapper focusSessionMapper,
      TaskMapper taskMapper,
      Clock clock,
      ObjectProvider<SyncEventHub> syncEventHubProvider) {
    this(focusSessionMapper, taskMapper, clock, syncEventHubProvider.getIfAvailable());
  }

  public FocusSessionService(
      FocusSessionMapper focusSessionMapper, TaskMapper taskMapper, Clock clock) {
    this(focusSessionMapper, taskMapper, clock, (SyncEventHub) null);
  }

  FocusSessionService(
      FocusSessionMapper focusSessionMapper,
      TaskMapper taskMapper,
      Clock clock,
      SyncEventHub syncEventHub) {
    this.focusSessionMapper = focusSessionMapper;
    this.taskMapper = taskMapper;
    this.clock = clock;
    this.syncEventHub = syncEventHub;
  }

  public FocusSessionResponse record(Long userId, CreateFocusSessionRequest request) {
    String mode = request.mode().trim().toLowerCase();
    if (!ALLOWED_MODES.contains(mode)) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "INVALID_FOCUS_MODE", "专注模式仅支持 warmup、focus 或 long");
    }
    if (request.taskId() != null) {
      TaskEntity owned =
          taskMapper.selectOne(
              Wrappers.<TaskEntity>lambdaQuery()
                  .eq(TaskEntity::getId, request.taskId())
                  .eq(TaskEntity::getUserId, userId));
      if (owned == null) {
        throw new ApiException(HttpStatus.NOT_FOUND, "TASK_NOT_FOUND", "任务不存在");
      }
    }

    Instant endedAt = request.endedAt() != null ? request.endedAt() : clock.instant();
    Instant startedAt =
        request.startedAt() != null
            ? request.startedAt()
            : endedAt.minusSeconds(request.actualSeconds());
    if (endedAt.isBefore(startedAt)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", "专注结束时间不能早于开始时间");
    }

    FocusSessionEntity entity = new FocusSessionEntity();
    entity.setUserId(userId);
    entity.setTaskId(request.taskId());
    entity.setMode(mode);
    entity.setPlannedSeconds(request.plannedSeconds());
    entity.setActualSeconds(request.actualSeconds());
    entity.setCompleted(request.completed());
    entity.setStartedAt(startedAt);
    entity.setEndedAt(endedAt);
    focusSessionMapper.insert(entity);
    if (syncEventHub != null) {
      syncEventHub.publish(userId, "FOCUS", "RECORDED", entity.getId(), null);
    }
    return FocusSessionResponse.from(entity);
  }

  public FocusSummaryResponse summary(Long userId, int days) {
    if (!ALLOWED_DAYS.contains(days)) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "INVALID_FOCUS_DAYS", "专注统计天数仅支持 7、30、90、180 或 365");
    }
    LocalDate endDate = LocalDate.now(clock.withZone(TaskService.BUSINESS_ZONE));
    LocalDate startDate = endDate.minusDays(days - 1L);
    List<FocusSessionEntity> sessions = listInRange(userId, startDate, endDate);
    Map<LocalDate, Integer> dailyMinutes = aggregateDailyMinutes(sessions, startDate, endDate);
    int totalSeconds =
        sessions.stream()
            .mapToInt(item -> item.getActualSeconds() == null ? 0 : item.getActualSeconds())
            .sum();
    return new FocusSummaryResponse(
        days, startDate, endDate, sessions.size(), secondsToMinutes(totalSeconds), dailyMinutes);
  }

  public Map<LocalDate, Integer> dailyMinutesForRange(
      Long userId, LocalDate startDate, LocalDate endDate) {
    List<FocusSessionEntity> sessions = listInRange(userId, startDate, endDate);
    return aggregateDailyMinutes(sessions, startDate, endDate);
  }

  private List<FocusSessionEntity> listInRange(
      Long userId, LocalDate startDate, LocalDate endDate) {
    Instant start = startDate.atStartOfDay(TaskService.BUSINESS_ZONE).toInstant();
    Instant endExclusive = endDate.plusDays(1).atStartOfDay(TaskService.BUSINESS_ZONE).toInstant();
    List<FocusSessionEntity> result =
        focusSessionMapper.selectList(
            Wrappers.<FocusSessionEntity>lambdaQuery()
                .eq(FocusSessionEntity::getUserId, userId)
                .ge(FocusSessionEntity::getStartedAt, start)
                .lt(FocusSessionEntity::getStartedAt, endExclusive));
    return result == null ? List.of() : result;
  }

  private Map<LocalDate, Integer> aggregateDailyMinutes(
      List<FocusSessionEntity> sessions, LocalDate startDate, LocalDate endDate) {
    Map<LocalDate, Integer> secondsByDate = new LinkedHashMap<>();
    for (LocalDate date = startDate; !date.isAfter(endDate); date = date.plusDays(1)) {
      secondsByDate.put(date, 0);
    }
    for (FocusSessionEntity session : sessions) {
      if (session.getStartedAt() == null || session.getActualSeconds() == null) {
        continue;
      }
      LocalDate date = session.getStartedAt().atZone(TaskService.BUSINESS_ZONE).toLocalDate();
      secondsByDate.computeIfPresent(date, (key, value) -> value + session.getActualSeconds());
    }
    Map<LocalDate, Integer> minutesByDate = new LinkedHashMap<>();
    secondsByDate.forEach((date, seconds) -> minutesByDate.put(date, secondsToMinutes(seconds)));
    return minutesByDate;
  }

  public static int secondsToMinutes(int seconds) {
    if (seconds <= 0) {
      return 0;
    }
    return Math.max(1, (int) Math.round(seconds / 60.0));
  }
}
