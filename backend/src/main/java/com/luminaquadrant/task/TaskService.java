package com.luminaquadrant.task;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.luminaquadrant.common.api.ApiException;
import com.luminaquadrant.config.RedisProperties;
import com.luminaquadrant.sync.SyncEventHub;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

@Service
public class TaskService {

  private static final Logger log = LoggerFactory.getLogger(TaskService.class);
  public static final ZoneId BUSINESS_ZONE = ZoneId.of("Asia/Shanghai");
  private static final int DEFAULT_LIST_LIMIT = 500;
  private static final int MAX_LIST_LIMIT = 1000;
  private static final int MAX_PAGE_SIZE = 100;
  private static final Set<TaskStatus> ACTIVE_STATUSES =
      EnumSet.of(TaskStatus.TODO, TaskStatus.IN_PROGRESS);
  private static final Set<TaskStatus> CLOSED_STATUSES =
      EnumSet.of(TaskStatus.COMPLETED, TaskStatus.CANCELLED);
  private static final long ORDER_STEP = 1024L;

  private final TaskMapper taskMapper;
  private final Clock clock;
  private final TaskDetailsService detailsService;
  private final RedisProperties redisProperties;
  private final StringRedisTemplate redisTemplate;
  private final SyncEventHub syncEventHub;

  @Autowired
  public TaskService(
      TaskMapper taskMapper,
      Clock clock,
      RedisProperties redisProperties,
      ObjectProvider<StringRedisTemplate> redisTemplateProvider,
      ObjectProvider<SyncEventHub> syncEventHubProvider) {
    this(
        taskMapper,
        clock,
        redisProperties,
        redisTemplateProvider.getIfAvailable(),
        syncEventHubProvider.getIfAvailable());
  }

  public TaskService(TaskMapper taskMapper, Clock clock) {
    this(taskMapper, clock, disabledRedis(), (StringRedisTemplate) null, null);
  }

  TaskService(
      TaskMapper taskMapper,
      Clock clock,
      RedisProperties redisProperties,
      StringRedisTemplate redisTemplate) {
    this(taskMapper, clock, redisProperties, redisTemplate, null);
  }

  TaskService(
      TaskMapper taskMapper,
      Clock clock,
      RedisProperties redisProperties,
      StringRedisTemplate redisTemplate,
      SyncEventHub syncEventHub) {
    this.taskMapper = taskMapper;
    this.clock = clock;
    this.detailsService = new TaskDetailsService(taskMapper, clock);
    this.redisProperties = redisProperties;
    this.redisTemplate = redisTemplate;
    this.syncEventHub = syncEventHub;
  }

  public List<TaskResponse> list(
      Long userId, TaskStatus status, Quadrant quadrant, LocalDate plannedDate) {
    return list(userId, status, quadrant, plannedDate, null);
  }

  public List<TaskResponse> list(
      Long userId, TaskStatus status, Quadrant quadrant, LocalDate plannedDate, Integer limit) {
    ensureRecurringInstances(userId, today());
    int resolvedLimit =
        limit == null ? DEFAULT_LIST_LIMIT : Math.max(1, Math.min(limit, MAX_LIST_LIMIT));
    var query = buildListQuery(userId, status, quadrant, plannedDate);
    List<TaskEntity> raw = taskMapper.selectList(query);
    List<TaskEntity> tasks = raw == null ? List.of() : new java.util.ArrayList<>(raw);
    if (tasks instanceof java.util.ArrayList<TaskEntity>) {
      tasks.sort(orderComparator());
    }
    return tasks.stream().limit(resolvedLimit).map(TaskResponse::from).toList();
  }

  public TaskPageResponse listPage(
      Long userId,
      TaskStatus status,
      Quadrant quadrant,
      LocalDate plannedDate,
      int page,
      int size) {
    ensureRecurringInstances(userId, today());
    int safePage = Math.max(0, page);
    int safeSize = Math.max(1, Math.min(size, MAX_PAGE_SIZE));
    var query = buildListQuery(userId, status, quadrant, plannedDate);
    List<TaskEntity> raw = taskMapper.selectList(query);
    List<TaskEntity> tasks = raw == null ? List.of() : new java.util.ArrayList<>(raw);
    if (tasks instanceof java.util.ArrayList<TaskEntity>) {
      tasks.sort(orderComparator());
    }
    long total = tasks.size();
    int fromIndex = Math.min(safePage * safeSize, tasks.size());
    int toIndex = Math.min(fromIndex + safeSize, tasks.size());
    List<TaskResponse> items =
        tasks.subList(fromIndex, toIndex).stream().map(TaskResponse::from).toList();
    return new TaskPageResponse(items, safePage, safeSize, total, toIndex < total);
  }

  private com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<TaskEntity>
      buildListQuery(Long userId, TaskStatus status, Quadrant quadrant, LocalDate plannedDate) {
    return Wrappers.<TaskEntity>lambdaQuery()
        .eq(TaskEntity::getUserId, userId)
        .eq(status != null, TaskEntity::getStatus, status)
        .eq(quadrant != null, TaskEntity::getImportant, quadrant != null && quadrant.important())
        .eq(quadrant != null, TaskEntity::getUrgent, quadrant != null && quadrant.urgent())
        .eq(plannedDate != null, TaskEntity::getPlannedDate, plannedDate);
  }

  public TaskResponse create(Long userId, CreateTaskRequest request) {
    TaskEntity task = new TaskEntity();
    task.setUserId(userId);
    task.setTitle(normalizeTitle(request.title()));
    task.setImportant(request.important());
    task.setUrgent(request.urgent());
    task.setStatus(TaskStatus.TODO);
    task.setPostponeCount(0);
    detailsService.applyCreate(task, userId, request);
    task.setSortOrder(nextOrder(userId, task.getImportant(), task.getUrgent()));
    taskMapper.insert(task);
    if (!"never".equals(task.getRepeatFreq())) {
      invalidateRecurringCache(userId);
    }
    publishTaskSync(userId, "CREATED", task.getId());
    return TaskResponse.from(task);
  }

  @Transactional
  public List<TaskResponse> batchCreate(Long userId, BatchCreateTasksRequest request) {
    return request.items().stream().map(item -> create(userId, item)).toList();
  }

  public TaskResponse get(Long userId, Long taskId) {
    return TaskResponse.from(findOwned(userId, taskId));
  }

  public TaskResponse update(Long userId, Long taskId, UpdateTaskRequest request) {
    TaskEntity task = findOwned(userId, taskId);
    Quadrant previous = Quadrant.from(task.getImportant(), task.getUrgent());
    boolean changed = false;
    if (request.hasTitle()) {
      task.setTitle(normalizeTitle(request.title()));
      changed = true;
    }
    if (request.hasImportant()) {
      task.setImportant(requiredBoolean(request.important(), "important"));
      changed = true;
    }
    if (request.hasUrgent()) {
      task.setUrgent(requiredBoolean(request.urgent(), "urgent"));
      changed = true;
    }
    if (detailsService.applyUpdate(task, userId, request)) changed = true;
    Quadrant current = Quadrant.from(task.getImportant(), task.getUrgent());
    if (current != previous) {
      task.setSortOrder(nextOrder(userId, current.important(), current.urgent()));
      changed = true;
    }
    if (changed) {
      taskMapper.update(null, mutableUpdate(userId, task));
      if (!"never".equals(task.getRepeatFreq())) {
        invalidateRecurringCache(userId);
      }
      publishTaskSync(userId, "UPDATED", task.getId());
    }
    return TaskResponse.from(task);
  }

  @Transactional
  public TaskResponse move(Long userId, Long taskId, MoveTaskRequest request) {
    TaskEntity task = findOwned(userId, taskId);
    Quadrant quadrant = request.quadrant();
    List<TaskEntity> peers =
        quadrantTasks(userId, quadrant).stream()
            .filter(candidate -> !candidate.getId().equals(taskId))
            .collect(java.util.stream.Collectors.toCollection(java.util.ArrayList::new));
    TaskEntity before = findPeer(userId, taskId, request.beforeTaskId(), peers);
    TaskEntity after = findPeer(userId, taskId, request.afterTaskId(), peers);
    if (before != null && after != null && order(before) > order(after)) {
      throw validation("移动位置的前后顺序无效");
    }
    long order = positionOrder(before, after, peers);
    if (collides(order, peers)) {
      resequence(userId, peers);
      order = positionOrder(before, after, peers);
    }
    task.setImportant(quadrant.important());
    task.setUrgent(quadrant.urgent());
    task.setSortOrder(order);
    LambdaUpdateWrapper<TaskEntity> update = ownedUpdate(userId, taskId);
    update
        .set(TaskEntity::getImportant, task.getImportant())
        .set(TaskEntity::getUrgent, task.getUrgent())
        .set(TaskEntity::getSortOrder, task.getSortOrder());
    taskMapper.update(null, update);
    publishTaskSync(userId, "MOVED", taskId);
    return TaskResponse.from(task);
  }

  public void delete(Long userId, Long taskId) {
    int deleted =
        taskMapper.delete(
            Wrappers.<TaskEntity>lambdaQuery()
                .eq(TaskEntity::getId, taskId)
                .eq(TaskEntity::getUserId, userId));
    if (deleted == 0) throw notFound();
    publishTaskSync(userId, "DELETED", taskId);
  }

  public TodayTasksResponse today(Long userId) {
    LocalDate today = today();
    ensureRecurringInstances(userId, today);
    Instant dayStart = today.atStartOfDay(BUSINESS_ZONE).toInstant();
    Instant nextDayStart = today.plusDays(1).atStartOfDay(BUSINESS_ZONE).toInstant();

    List<TaskResponse> overdue =
        taskMapper
            .selectList(
                Wrappers.<TaskEntity>lambdaQuery()
                    .eq(TaskEntity::getUserId, userId)
                    .in(TaskEntity::getStatus, ACTIVE_STATUSES)
                    .lt(TaskEntity::getPlannedDate, today))
            .stream()
            .map(TaskResponse::from)
            .toList();
    List<TaskResponse> todayTasks =
        taskMapper
            .selectList(
                Wrappers.<TaskEntity>lambdaQuery()
                    .eq(TaskEntity::getUserId, userId)
                    .in(TaskEntity::getStatus, ACTIVE_STATUSES)
                    .eq(TaskEntity::getPlannedDate, today))
            .stream()
            .map(TaskResponse::from)
            .toList();
    // 成绩算在「任务所属的那一天」，而不是做到几点几分：
    // 昨晚 23:50 开始、今晨 00:10 做完的事，仍然属于昨天。
    // 没有计划日期的任务才回退到「按完成时刻」。
    List<TaskResponse> completedToday =
        taskMapper
            .selectList(
                Wrappers.<TaskEntity>lambdaQuery()
                    .eq(TaskEntity::getUserId, userId)
                    .eq(TaskEntity::getStatus, TaskStatus.COMPLETED)
                    .and(
                        w ->
                            w.eq(TaskEntity::getPlannedDate, today)
                                .or(
                                    o ->
                                        o.isNull(TaskEntity::getPlannedDate)
                                            .ge(TaskEntity::getCompletedAt, dayStart)
                                            .lt(TaskEntity::getCompletedAt, nextDayStart))))
            .stream()
            .map(TaskResponse::from)
            .toList();
    return new TodayTasksResponse(overdue, todayTasks, completedToday);
  }

  public TaskResponse start(Long userId, Long taskId) {
    TaskEntity task = findActive(userId, taskId);
    if (task.getStatus() != TaskStatus.TODO) throw invalidState();
    LambdaUpdateWrapper<TaskEntity> update = stateUpdate(userId, taskId, task.getStatus());
    update.set(TaskEntity::getStatus, TaskStatus.IN_PROGRESS);
    update.set(TaskEntity::getStartedAt, clock.instant());
    return applyStateUpdate(userId, taskId, update);
  }

  public TaskResponse complete(Long userId, Long taskId) {
    TaskEntity task = findActive(userId, taskId);
    LambdaUpdateWrapper<TaskEntity> update = stateUpdate(userId, taskId, task.getStatus());
    update.set(TaskEntity::getStatus, TaskStatus.COMPLETED);
    update.set(TaskEntity::getCompletedAt, clock.instant());
    return applyStateUpdate(userId, taskId, update);
  }

  public TaskResponse cancel(Long userId, Long taskId) {
    TaskEntity task = findActive(userId, taskId);
    LambdaUpdateWrapper<TaskEntity> update = stateUpdate(userId, taskId, task.getStatus());
    update.set(TaskEntity::getStatus, TaskStatus.CANCELLED);
    return applyStateUpdate(userId, taskId, update);
  }

  public TaskResponse postpone(Long userId, Long taskId) {
    TaskEntity task = findActive(userId, taskId);
    LocalDate tomorrow = LocalDate.now(clock.withZone(BUSINESS_ZONE)).plusDays(1);
    LambdaUpdateWrapper<TaskEntity> update = stateUpdate(userId, taskId, task.getStatus());
    update.set(TaskEntity::getPlannedDate, tomorrow);
    update.set(TaskEntity::getDuePreset, "exact");
    update.setSql("postpone_count = postpone_count + 1");
    return applyStateUpdate(userId, taskId, update);
  }

  public TaskResponse reopen(Long userId, Long taskId) {
    TaskEntity task = findOwned(userId, taskId);
    if (!CLOSED_STATUSES.contains(task.getStatus())) {
      throw invalidState();
    }
    LambdaUpdateWrapper<TaskEntity> update = stateUpdate(userId, taskId, task.getStatus());
    update.set(TaskEntity::getStatus, TaskStatus.TODO);
    update.set(TaskEntity::getStartedAt, null);
    update.set(TaskEntity::getCompletedAt, null);
    return applyStateUpdate(userId, taskId, update);
  }

  private List<TaskEntity> quadrantTasks(Long userId, Quadrant quadrant) {
    List<TaskEntity> tasks =
        taskMapper.selectList(
            Wrappers.<TaskEntity>lambdaQuery()
                .eq(TaskEntity::getUserId, userId)
                .eq(TaskEntity::getImportant, quadrant.important())
                .eq(TaskEntity::getUrgent, quadrant.urgent()));
    tasks.sort(orderComparator());
    return tasks;
  }

  private LocalDate today() {
    return LocalDate.now(clock.withZone(BUSINESS_ZONE));
  }

  /**
   * 重复任务没有后台调度器，改成「读的时候顺手补上」。
   *
   * <p>幂等性靠日期自证：新实例的计划日期就是「本该到今天为止的最近一次」， 下一次进来时它还没完成、日期也不早于今天，就不会再生成第二个。
   */
  private void ensureRecurringInstances(Long userId, LocalDate today) {
    String cacheKey = recurringCacheKey(userId, today);
    if (isRecurringCheckedToday(cacheKey)) {
      return;
    }
    List<TaskEntity> recurring =
        taskMapper.selectList(
            Wrappers.<TaskEntity>lambdaQuery()
                .eq(TaskEntity::getUserId, userId)
                .ne(TaskEntity::getRepeatFreq, "never")
                .ne(TaskEntity::getStatus, TaskStatus.CANCELLED)
                .isNotNull(TaskEntity::getPlannedDate));
    if (recurring.isEmpty()) {
      markRecurringCheckedToday(cacheKey, today);
      return;
    }

    // 按系列归组，取计划日期最新的那条当种子
    Map<String, TaskEntity> newestPerSeries = new HashMap<>();
    for (TaskEntity task : recurring) {
      String key = seriesKeyOf(task);
      TaskEntity current = newestPerSeries.get(key);
      if (current == null || isLater(task, current)) newestPerSeries.put(key, task);
    }

    for (Map.Entry<String, TaskEntity> entry : newestPerSeries.entrySet()) {
      TaskEntity seed = entry.getValue();
      if (seed.getStatus() != TaskStatus.COMPLETED) continue;
      // 今天刚做完的，说明「今天这一份」已经通过它满足了，下一份从明天算起。
      // 否则会在你刚拉伸完的下一秒，再递给你一份今天要做的一模一样的任务。
      LocalDate anchor = finishedToday(seed, today) ? today : seed.getPlannedDate();
      LocalDate next = latestDueDate(anchor, seed.getRepeatFreq(), today);
      if (next == null) continue;
      spawnInstance(userId, seed, next, entry.getKey());
    }
    markRecurringCheckedToday(cacheKey, today);
  }

  private String recurringCacheKey(Long userId, LocalDate today) {
    return redisProperties.resolvedKeyPrefix() + ":recurring:done:" + userId + ":" + today;
  }

  private boolean isRecurringCheckedToday(String key) {
    if (!useRedis()) return false;
    try {
      return Boolean.TRUE.equals(redisTemplate.hasKey(key));
    } catch (RuntimeException ex) {
      log.debug("Redis recurring cache check failed: {}", ex.getMessage());
      return false;
    }
  }

  private void markRecurringCheckedToday(String key, LocalDate today) {
    if (!useRedis()) return;
    try {
      Instant nextMidnight = today.plusDays(1).atStartOfDay(BUSINESS_ZONE).toInstant();
      Duration ttl = Duration.between(clock.instant(), nextMidnight).plusMinutes(5);
      if (ttl.isNegative() || ttl.isZero()) {
        ttl = Duration.ofHours(1);
      }
      redisTemplate.opsForValue().set(key, "1", ttl);
    } catch (RuntimeException ex) {
      log.debug("Redis recurring cache write failed: {}", ex.getMessage());
    }
  }

  private void invalidateRecurringCache(Long userId) {
    if (!useRedis()) return;
    try {
      redisTemplate.delete(recurringCacheKey(userId, today()));
    } catch (RuntimeException ex) {
      log.debug("Redis recurring cache invalidation failed: {}", ex.getMessage());
    }
  }

  private boolean useRedis() {
    return redisProperties != null && redisProperties.isEnabled() && redisTemplate != null;
  }

  private static RedisProperties disabledRedis() {
    RedisProperties props = new RedisProperties();
    props.setEnabled(false);
    return props;
  }

  private static boolean isLater(TaskEntity candidate, TaskEntity current) {
    int byDate = candidate.getPlannedDate().compareTo(current.getPlannedDate());
    if (byDate != 0) return byDate > 0;
    if (candidate.getId() == null || current.getId() == null) return false;
    return candidate.getId() > current.getId();
  }

  /** 返回该系列「不晚于今天」的最近一次日期；还没到下一次就返回 null。 */
  private static LocalDate latestDueDate(LocalDate from, String freq, LocalDate today) {
    LocalDate cursor = from;
    LocalDate result = null;
    for (int guard = 0; guard < 400; guard++) {
      cursor = advance(cursor, freq);
      if (cursor.isAfter(today)) break;
      result = cursor;
    }
    return result;
  }

  private static LocalDate advance(LocalDate date, String freq) {
    return switch (freq) {
      case "daily" -> date.plusDays(1);
      case "weekly" -> date.plusWeeks(1);
      case "monthly" -> date.plusMonths(1);
      default -> date.plusYears(100);
    };
  }

  private static String seriesKeyOf(TaskEntity task) {
    return task.getSeriesKey() != null ? task.getSeriesKey() : "s" + task.getId();
  }

  private boolean finishedToday(TaskEntity seed, LocalDate today) {
    return seed.getCompletedAt() != null
        && seed.getCompletedAt().atZone(BUSINESS_ZONE).toLocalDate().isEqual(today);
  }

  private void spawnInstance(Long userId, TaskEntity seed, LocalDate date, String seriesKey) {
    TaskEntity copy = new TaskEntity();
    copy.setUserId(userId);
    copy.setTitle(seed.getTitle());
    copy.setNotes(seed.getNotes());
    copy.setFirstStep(seed.getFirstStep());
    copy.setImportant(seed.getImportant());
    copy.setUrgent(seed.getUrgent());
    copy.setPlannedDate(date);
    copy.setRepeatFreq(seed.getRepeatFreq());
    copy.setSeriesKey(seriesKey);
    copy.setEstimateMinutes(seed.getEstimateMinutes());
    copy.setReminderPreset(seed.getReminderPreset());
    copy.setReminderMinutesBefore(seed.getReminderMinutesBefore());
    copy.setDuePreset(seed.getDuePreset());
    copy.setSubtasks(seed.getSubtasks());
    copy.setTags(seed.getTags());
    copy.setDependsOn(seed.getDependsOn());
    copy.setStatus(TaskStatus.TODO);
    copy.setSortOrder(nextOrder(userId, seed.getImportant(), seed.getUrgent()));
    try {
      taskMapper.insert(copy);
    } catch (DuplicateKeyException ignored) {
      // 并发补生成：两个请求同时看到「这条已完成」，各自想补一份。
      // 唯一索引 (user_id, series_key, planned_date) 兜住，第二个人安静退出。
    }
  }

  private long nextOrder(Long userId, boolean important, boolean urgent) {
    List<TaskEntity> tasks =
        taskMapper.selectList(
            Wrappers.<TaskEntity>lambdaQuery()
                .eq(TaskEntity::getUserId, userId)
                .eq(TaskEntity::getImportant, important)
                .eq(TaskEntity::getUrgent, urgent));
    long maximum = tasks.stream().mapToLong(this::order).max().orElse(0L);
    return maximum + ORDER_STEP;
  }

  private TaskEntity findPeer(Long userId, Long taskId, Long peerId, List<TaskEntity> peers) {
    if (peerId == null) return null;
    if (peerId.equals(taskId)) throw validation("移动位置不能引用任务自身");
    findOwned(userId, peerId);
    return peers.stream()
        .filter(candidate -> candidate.getId().equals(peerId))
        .findFirst()
        .orElseThrow(() -> validation("位置参照任务不在目标象限"));
  }

  private long positionOrder(TaskEntity before, TaskEntity after, List<TaskEntity> peers) {
    if (before == null && after == null) {
      long maximum = peers.stream().mapToLong(this::order).max().orElse(0L);
      return maximum + ORDER_STEP;
    }
    if (before == null) return order(after) / 2;
    if (after == null) return order(before) + ORDER_STEP;
    return order(before) + (order(after) - order(before)) / 2;
  }

  private boolean collides(long order, List<TaskEntity> peers) {
    return order <= 0 || peers.stream().anyMatch(candidate -> order(candidate) == order);
  }

  private void resequence(Long userId, List<TaskEntity> peers) {
    peers.sort(orderComparator());
    for (int index = 0; index < peers.size(); index++) {
      TaskEntity peer = peers.get(index);
      long order = (index + 1L) * ORDER_STEP;
      peer.setSortOrder(order);
      taskMapper.update(
          null, ownedUpdate(userId, peer.getId()).set(TaskEntity::getSortOrder, order));
    }
  }

  private Comparator<TaskEntity> orderComparator() {
    return Comparator.comparing(
            TaskEntity::getSortOrder, Comparator.nullsLast(Comparator.naturalOrder()))
        .thenComparing(TaskEntity::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder()))
        .thenComparing(TaskEntity::getId, Comparator.nullsLast(Comparator.naturalOrder()));
  }

  private long order(TaskEntity task) {
    return task.getSortOrder() == null ? 0L : task.getSortOrder();
  }

  private LambdaUpdateWrapper<TaskEntity> mutableUpdate(Long userId, TaskEntity task) {
    return ownedUpdate(userId, task.getId())
        .set(TaskEntity::getTitle, task.getTitle())
        .set(TaskEntity::getNotes, task.getNotes())
        .set(TaskEntity::getFirstStep, task.getFirstStep())
        .set(TaskEntity::getImportant, task.getImportant())
        .set(TaskEntity::getUrgent, task.getUrgent())
        .set(TaskEntity::getPlannedDate, task.getPlannedDate())
        .set(TaskEntity::getRepeatFreq, task.getRepeatFreq())
        .set(TaskEntity::getEstimateMinutes, task.getEstimateMinutes())
        .set(TaskEntity::getReminderPreset, task.getReminderPreset())
        .set(TaskEntity::getReminderMinutesBefore, task.getReminderMinutesBefore())
        .set(TaskEntity::getReminderNotifyAt, task.getReminderNotifyAt())
        .set(TaskEntity::getDuePreset, task.getDuePreset())
        .set(TaskEntity::getDueTime, task.getDueTime())
        .set(TaskEntity::getSortOrder, task.getSortOrder())
        .set(TaskEntity::getSubtasks, task.getSubtasks())
        .set(TaskEntity::getTags, task.getTags())
        .set(TaskEntity::getDependsOn, task.getDependsOn());
  }

  private TaskEntity findOwned(Long userId, Long taskId) {
    TaskEntity task =
        taskMapper.selectOne(
            Wrappers.<TaskEntity>lambdaQuery()
                .eq(TaskEntity::getId, taskId)
                .eq(TaskEntity::getUserId, userId));
    if (task == null) throw notFound();
    return task;
  }

  private TaskEntity findActive(Long userId, Long taskId) {
    TaskEntity task = findOwned(userId, taskId);
    if (!ACTIVE_STATUSES.contains(task.getStatus())) throw invalidState();
    return task;
  }

  private TaskResponse applyStateUpdate(
      Long userId, Long taskId, LambdaUpdateWrapper<TaskEntity> update) {
    if (taskMapper.update(null, update) == 0) throw invalidState();
    publishTaskSync(userId, "STATUS_CHANGED", taskId);
    return get(userId, taskId);
  }

  private void publishTaskSync(Long userId, String action, Long taskId) {
    if (syncEventHub != null) {
      syncEventHub.publish(userId, "TASK", action, taskId, null);
    }
  }

  private LambdaUpdateWrapper<TaskEntity> ownedUpdate(Long userId, Long taskId) {
    return Wrappers.<TaskEntity>lambdaUpdate()
        .eq(TaskEntity::getId, taskId)
        .eq(TaskEntity::getUserId, userId);
  }

  private LambdaUpdateWrapper<TaskEntity> stateUpdate(
      Long userId, Long taskId, TaskStatus expectedStatus) {
    return ownedUpdate(userId, taskId).eq(TaskEntity::getStatus, expectedStatus);
  }

  private String normalizeTitle(String title) {
    if (!StringUtils.hasText(title)) {
      throw validation("任务标题不能为空");
    }
    return title.trim();
  }

  private Boolean requiredBoolean(Boolean value, String field) {
    if (value == null) throw validation(field + " 不能为 null");
    return value;
  }

  private ApiException validation(String message) {
    return new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", message);
  }

  private ApiException notFound() {
    return new ApiException(HttpStatus.NOT_FOUND, "TASK_NOT_FOUND", "任务不存在");
  }

  private ApiException invalidState() {
    return new ApiException(HttpStatus.CONFLICT, "INVALID_TASK_STATE", "当前任务状态不允许此操作");
  }
}
