package com.luminaquadrant.task;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.luminaquadrant.common.api.ApiException;
import com.luminaquadrant.common.api.ErrorCode;
import com.luminaquadrant.config.RedisProperties;
import com.luminaquadrant.sync.SyncEventHub;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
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
    int resolvedLimit =
        limit == null ? DEFAULT_LIST_LIMIT : Math.max(1, Math.min(limit, MAX_LIST_LIMIT));
    var query = buildOrderedListQuery(userId, status, quadrant, plannedDate);
    query.last("LIMIT " + resolvedLimit);
    List<TaskEntity> raw = taskMapper.selectList(query);
    if (raw == null || raw.isEmpty()) {
      return List.of();
    }
    List<TaskEntity> tasks = new java.util.ArrayList<>(raw);
    tasks.sort(orderComparator());
    return tasks.stream().limit(resolvedLimit).map(TaskResponse::from).toList();
  }

  public TaskPageResponse listPage(
      Long userId,
      TaskStatus status,
      Quadrant quadrant,
      LocalDate plannedDate,
      int page,
      int size) {
    int safePage = Math.max(0, page);
    int safeSize = Math.max(1, Math.min(size, MAX_PAGE_SIZE));
    Long count = taskMapper.selectCount(buildListQuery(userId, status, quadrant, plannedDate));
    long total = count == null ? 0L : count;
    long offset = (long) safePage * safeSize;
    if (total == 0L || offset >= total) {
      return new TaskPageResponse(List.of(), safePage, safeSize, total, false);
    }
    var pageQuery =
        buildOrderedListQuery(userId, status, quadrant, plannedDate)
            .last("LIMIT " + safeSize + " OFFSET " + offset);
    List<TaskEntity> raw = taskMapper.selectList(pageQuery);
    List<TaskEntity> tasks = raw == null ? List.of() : new java.util.ArrayList<>(raw);
    if (tasks.size() > 1) {
      tasks.sort(orderComparator());
    }
    List<TaskResponse> items = tasks.stream().map(TaskResponse::from).toList();
    boolean hasMore = offset + items.size() < total;
    return new TaskPageResponse(items, safePage, safeSize, total, hasMore);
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

  private com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<TaskEntity>
      buildOrderedListQuery(
          Long userId, TaskStatus status, Quadrant quadrant, LocalDate plannedDate) {
    return buildListQuery(userId, status, quadrant, plannedDate)
        .orderByAsc(TaskEntity::getSortOrder)
        .orderByDesc(TaskEntity::getCreatedAt)
        .orderByAsc(TaskEntity::getId);
  }

  public TaskResponse create(Long userId, CreateTaskRequest request) {
    TaskEntity task = new TaskEntity();
    task.setUserId(userId);
    task.setTitle(normalizeTitle(request.title()));
    task.setImportant(request.important());
    task.setUrgent(request.urgent());
    task.setStatus(TaskStatus.TODO);
    task.setPostponeCount(0);
    Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
    task.setCreatedAt(now);
    task.setUpdatedAt(now);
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
    if (userId == null || userId <= 0) {
      throw new ApiException(ErrorCode.UNAUTHORIZED, "无效的用户身份");
    }
    if (request == null || request.items() == null || request.items().isEmpty()) {
      return List.of();
    }
    List<CreateTaskRequest> items = request.items();
    // 预查本次批量涉及象限的最大 sort_order（最多 4 次 LIMIT 1 索引点查），消除 O(n²) 全象限扫描
    Map<Quadrant, Long> nextOrderByQuadrant = new java.util.EnumMap<>(Quadrant.class);
    List<TaskEntity> entities = new java.util.ArrayList<>(items.size());
    Instant batchNow = clock.instant().truncatedTo(ChronoUnit.MICROS);
    boolean hasRecurring = false;
    for (int i = 0; i < items.size(); i++) {
      CreateTaskRequest item = items.get(i);
      if (item == null) {
        throw new ApiException(ErrorCode.VALIDATION_FAILED, "第 " + (i + 1) + " 条任务参数不能为空");
      }
      TaskEntity task = new TaskEntity();
      task.setUserId(userId);
      task.setTitle(normalizeTitle(item.title()));
      task.setImportant(requiredBoolean(item.important(), "important"));
      task.setUrgent(requiredBoolean(item.urgent(), "urgent"));
      task.setStatus(TaskStatus.TODO);
      task.setPostponeCount(0);
      task.setCreatedAt(batchNow);
      task.setUpdatedAt(batchNow);
      detailsService.applyCreate(task, userId, item);
      Quadrant q = Quadrant.from(task.getImportant(), task.getUrgent());
      long currentMax =
          nextOrderByQuadrant.computeIfAbsent(
              q, key -> currentMaxOrder(userId, key.important(), key.urgent()));
      long assignedOrder =
          currentMax > Long.MAX_VALUE - ORDER_STEP ? Long.MAX_VALUE : currentMax + ORDER_STEP;
      nextOrderByQuadrant.put(q, assignedOrder);
      task.setSortOrder(assignedOrder);
      if (!"never".equals(task.getRepeatFreq())) {
        hasRecurring = true;
      }
      entities.add(task);
    }
    taskMapper.insertBatch(entities);
    for (TaskEntity entity : entities) {
      if (entity.getId() == null) {
        throw new IllegalStateException("Batch insert did not populate generated task id");
      }
    }
    if (hasRecurring) {
      invalidateRecurringCache(userId);
    }
    publishTaskSync(userId, "BATCH_CREATED", null);
    return entities.stream().map(TaskResponse::from).toList();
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

  /** 为今日工作台提供精选候选待办（按 Q1→Q4 排序并限量裁剪，避免前端拉取全量任务表）。 */
  public List<TaskResponse> fallbackCandidates(Long userId, Set<Long> excludeIds, int limit) {
    int safeLimit = Math.max(1, Math.min(limit, 50));
    List<TaskEntity> raw =
        taskMapper.selectList(
            Wrappers.<TaskEntity>lambdaQuery()
                .eq(TaskEntity::getUserId, userId)
                .in(TaskEntity::getStatus, ACTIVE_STATUSES));
    if (raw == null || raw.isEmpty()) {
      return List.of();
    }
    return raw.stream()
        .filter(task -> excludeIds == null || !excludeIds.contains(task.getId()))
        .sorted(
            Comparator.comparingInt(
                    (TaskEntity task) -> quadrantPriority(task.getImportant(), task.getUrgent()))
                .thenComparing(orderComparator()))
        .limit(safeLimit)
        .map(TaskResponse::from)
        .toList();
  }

  /** 为今日工作台提供最近完成的任务摘要（限量裁剪）。 */
  public List<TaskResponse> recentCompleted(Long userId, int limit) {
    int safeLimit = Math.max(1, Math.min(limit, 20));
    List<TaskEntity> raw =
        taskMapper.selectList(
            Wrappers.<TaskEntity>lambdaQuery()
                .eq(TaskEntity::getUserId, userId)
                .eq(TaskEntity::getStatus, TaskStatus.COMPLETED)
                .isNotNull(TaskEntity::getCompletedAt)
                .orderByDesc(TaskEntity::getCompletedAt)
                .last("LIMIT " + safeLimit));
    if (raw == null || raw.isEmpty()) {
      return List.of();
    }
    return raw.stream().map(TaskResponse::from).toList();
  }

  private static int quadrantPriority(Boolean important, Boolean urgent) {
    boolean imp = Boolean.TRUE.equals(important);
    boolean urg = Boolean.TRUE.equals(urgent);
    if (imp && urg) return 0; // Q1
    if (imp) return 1; // Q2
    if (urg) return 2; // Q3
    return 3; // Q4
  }

  public TaskResponse start(Long userId, Long taskId) {
    TaskEntity task = findActive(userId, taskId);
    if (task.getStatus() != TaskStatus.TODO) throw invalidState();
    LambdaUpdateWrapper<TaskEntity> update = stateUpdate(userId, taskId, task.getStatus());
    update.set(TaskEntity::getStatus, TaskStatus.IN_PROGRESS);
    update.set(TaskEntity::getStartedAt, clock.instant());
    return applyStateUpdate(userId, taskId, update);
  }

  public TaskResponse stop(Long userId, Long taskId) {
    TaskEntity task = findActive(userId, taskId);
    if (task.getStatus() != TaskStatus.IN_PROGRESS) throw invalidState();
    LambdaUpdateWrapper<TaskEntity> update = stateUpdate(userId, taskId, task.getStatus());
    update.set(TaskEntity::getStatus, TaskStatus.TODO);
    update.set(TaskEntity::getStartedAt, null);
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
   * 显式/定时/登录触发重复任务补生成（不再在 GET 读接口中执行写副作用）。
   *
   * <p>幂等性靠唯一索引 (user_id, series_key, planned_date) 与按日 Redis 缓存双保险兜住。
   */
  public int rollRecurringTasksForUser(Long userId) {
    if (userId == null) {
      return 0;
    }
    return ensureRecurringInstances(userId, today());
  }

  public LocalDate currentBusinessDate() {
    return today();
  }

  private int ensureRecurringInstances(Long userId, LocalDate today) {
    String cacheKey = recurringCacheKey(userId, today);
    if (isRecurringCheckedToday(cacheKey)) {
      return 0;
    }
    List<TaskEntity> recurring =
        taskMapper.selectList(
            Wrappers.<TaskEntity>lambdaQuery()
                .eq(TaskEntity::getUserId, userId)
                .ne(TaskEntity::getRepeatFreq, "never")
                .ne(TaskEntity::getStatus, TaskStatus.CANCELLED)
                .isNotNull(TaskEntity::getPlannedDate));
    if (recurring == null || recurring.isEmpty()) {
      markRecurringCheckedToday(cacheKey, today);
      return 0;
    }

    // 按系列归组，取计划日期最新的那条当种子
    Map<String, TaskEntity> newestPerSeries = new HashMap<>();
    for (TaskEntity task : recurring) {
      String key = seriesKeyOf(task);
      TaskEntity current = newestPerSeries.get(key);
      if (current == null || isLater(task, current)) newestPerSeries.put(key, task);
    }

    int spawned = 0;
    for (Map.Entry<String, TaskEntity> entry : newestPerSeries.entrySet()) {
      TaskEntity seed = entry.getValue();
      if (seed.getStatus() != TaskStatus.COMPLETED) continue;
      // 今天刚做完的，说明「今天这一份」已经通过它满足了，下一份从明天算起。
      // 否则会在你刚拉伸完的下一秒，再递给你一份今天要做的一模一样的任务。
      LocalDate anchor = finishedToday(seed, today) ? today : seed.getPlannedDate();
      LocalDate next = latestDueDate(anchor, seed.getRepeatFreq(), today);
      if (next == null) continue;
      if (spawnInstance(userId, seed, next, entry.getKey())) {
        spawned++;
      }
    }
    markRecurringCheckedToday(cacheKey, today);
    if (spawned > 0) {
      publishTaskSync(userId, "RECURRING_ROLLED", null);
    }
    return spawned;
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

  private boolean spawnInstance(Long userId, TaskEntity seed, LocalDate date, String seriesKey) {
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
    copy.setPostponeCount(0);
    copy.setSortOrder(nextOrder(userId, seed.getImportant(), seed.getUrgent()));
    try {
      taskMapper.insert(copy);
      return true;
    } catch (DuplicateKeyException ignored) {
      // 并发补生成：唯一索引 (user_id, series_key, planned_date) 兜住，记录 debug 日志后幂等退出
      log.debug(
          "Skipped duplicate recurring task spawn for user={}, series={}, date={}",
          userId,
          seriesKey,
          date);
      return false;
    }
  }

  private long nextOrder(Long userId, boolean important, boolean urgent) {
    return currentMaxOrder(userId, important, urgent) + ORDER_STEP;
  }

  private long currentMaxOrder(Long userId, boolean important, boolean urgent) {
    List<TaskEntity> top =
        taskMapper.selectList(
            Wrappers.<TaskEntity>lambdaQuery()
                .select(TaskEntity::getSortOrder)
                .eq(TaskEntity::getUserId, userId)
                .eq(TaskEntity::getImportant, important)
                .eq(TaskEntity::getUrgent, urgent)
                .orderByDesc(TaskEntity::getSortOrder)
                .last("LIMIT 1"));
    if (top == null || top.isEmpty()) {
      return 0L;
    }
    return order(top.getFirst());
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
    return TaskTitleValidator.validateAndNormalize(title);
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
