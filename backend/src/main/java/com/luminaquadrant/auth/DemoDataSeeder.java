package com.luminaquadrant.auth;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.luminaquadrant.focus.FocusSessionEntity;
import com.luminaquadrant.focus.FocusSessionMapper;
import com.luminaquadrant.restday.RestDayEntity;
import com.luminaquadrant.restday.RestDayMapper;
import com.luminaquadrant.review.DailyReviewEntity;
import com.luminaquadrant.review.DailyReviewMapper;
import com.luminaquadrant.review.WeeklyReviewEntity;
import com.luminaquadrant.review.WeeklyReviewMapper;
import com.luminaquadrant.review.WeeklyReviewService;
import com.luminaquadrant.task.SubtaskDetails;
import com.luminaquadrant.task.TaskEntity;
import com.luminaquadrant.task.TaskJson;
import com.luminaquadrant.task.TaskMapper;
import com.luminaquadrant.task.TaskService;
import com.luminaquadrant.task.TaskStatus;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
public class DemoDataSeeder {

  private final TaskMapper taskMapper;
  private final FocusSessionMapper focusSessionMapper;
  private final DailyReviewMapper dailyReviewMapper;
  private final WeeklyReviewMapper weeklyReviewMapper;
  private final RestDayMapper restDayMapper;
  private final Clock clock;

  @Autowired
  public DemoDataSeeder(
      TaskMapper taskMapper,
      FocusSessionMapper focusSessionMapper,
      DailyReviewMapper dailyReviewMapper,
      WeeklyReviewMapper weeklyReviewMapper,
      ObjectProvider<RestDayMapper> restDayMapperProvider,
      Clock clock) {
    this(
        taskMapper,
        focusSessionMapper,
        dailyReviewMapper,
        weeklyReviewMapper,
        restDayMapperProvider.getIfAvailable(),
        clock);
  }

  public DemoDataSeeder(
      TaskMapper taskMapper,
      FocusSessionMapper focusSessionMapper,
      DailyReviewMapper dailyReviewMapper,
      WeeklyReviewMapper weeklyReviewMapper,
      Clock clock) {
    this(
        taskMapper,
        focusSessionMapper,
        dailyReviewMapper,
        weeklyReviewMapper,
        (RestDayMapper) null,
        clock);
  }

  DemoDataSeeder(
      TaskMapper taskMapper,
      FocusSessionMapper focusSessionMapper,
      DailyReviewMapper dailyReviewMapper,
      WeeklyReviewMapper weeklyReviewMapper,
      RestDayMapper restDayMapper,
      Clock clock) {
    this.taskMapper = taskMapper;
    this.focusSessionMapper = focusSessionMapper;
    this.dailyReviewMapper = dailyReviewMapper;
    this.weeklyReviewMapper = weeklyReviewMapper;
    this.restDayMapper = restDayMapper;
    this.clock = clock;
  }

  @Transactional
  public void clearUserData(Long userId) {
    focusSessionMapper.delete(
        Wrappers.<FocusSessionEntity>lambdaQuery().eq(FocusSessionEntity::getUserId, userId));
    weeklyReviewMapper.delete(
        Wrappers.<WeeklyReviewEntity>lambdaQuery().eq(WeeklyReviewEntity::getUserId, userId));
    dailyReviewMapper.delete(
        Wrappers.<DailyReviewEntity>lambdaQuery().eq(DailyReviewEntity::getUserId, userId));
    if (restDayMapper != null) {
      restDayMapper.delete(
          Wrappers.<RestDayEntity>lambdaQuery().eq(RestDayEntity::getUserId, userId));
    }
    taskMapper.delete(Wrappers.<TaskEntity>lambdaQuery().eq(TaskEntity::getUserId, userId));
  }

  @Transactional
  public void seed(Long userId) {
    LocalDate today = LocalDate.now(clock.withZone(TaskService.BUSINESS_ZONE));
    long order = 1024L;

    // 1. 今日活跃任务（覆盖 Q1-Q4，包含 1 条躺满 4 天且顺延 2 次的典型卡住任务）
    TaskEntity q1Today =
        insertTask(
            userId,
            "完成季度项目架构评审 PPT",
            "重点对齐多用户隔离方案、AI 引擎降级策略与上线验收清单。",
            "先打开演示模板，把封面和三页核心目录标题填上",
            true,
            true,
            today,
            45,
            TaskStatus.IN_PROGRESS,
            0,
            List.of(
                new SubtaskDetails("s1", "绘制系统分层架构图", true, 0),
                new SubtaskDetails("s2", "补充压测与容错降级数据", false, 1),
                new SubtaskDetails("s3", "预约评审会议并同步议程", false, 2)),
            List.of("架构", "高优先"),
            order += 1024L,
            atShanghai(today, 9, 20),
            null,
            atShanghai(today.minusDays(1), 20, 0));

    insertTask(
        userId,
        "整理核心模块自动化测试与 CI 流程",
        "任务较大一直拖延，需要拆成更小的第一步推进。",
        null,
        true,
        false,
        today.minusDays(1),
        60,
        TaskStatus.TODO,
        2,
        List.of(),
        List.of("工程质量", "长期"),
        order += 1024L,
        null,
        null,
        atShanghai(today.minusDays(4), 10, 0));

    TaskEntity q2Today =
        insertTask(
            userId,
            "精读《数据密集型应用系统设计》第 5 章",
            "整理主从复制延迟与读写一致性笔记到知识库。",
            "翻开第 5 章，先用 2 分钟画出同步与异步复制草图",
            true,
            false,
            today,
            30,
            TaskStatus.TODO,
            0,
            List.of(
                new SubtaskDetails("s4", "读完复制滞后小节", false, 0),
                new SubtaskDetails("s5", "输出 3 条实战摘录", false, 1)),
            List.of("阅读", "成长"),
            order += 1024L,
            null,
            null,
            atShanghai(today, 8, 30));

    insertTask(
        userId,
        "回复合作方发票抬头与寄送地址确认",
        "财务群里已发最新开票信息，核对后直接回复。",
        "打开邮件草稿箱，复制抬头税号",
        false,
        true,
        today,
        10,
        TaskStatus.TODO,
        0,
        List.of(),
        List.of("行政"),
        order += 1024L,
        null,
        null,
        atShanghai(today, 9, 0));

    insertTask(
        userId,
        "整理浏览器书签与桌面临时截图",
        "周末有空再统一归档，不必占用白天深度时间。",
        null,
        false,
        false,
        null,
        15,
        TaskStatus.TODO,
        0,
        List.of(),
        List.of("整理"),
        order += 1024L,
        null,
        null,
        atShanghai(today.minusDays(2), 21, 0));

    // 今日已完成 1 项，让今日进度条与趋势有真实数据
    insertTask(
        userId,
        "晨间梳理今日四象限优先级",
        "明确今天最关键的两件重要事项，减少上下文切换。",
        "打开四象限看板，把今天要做的事排到顶部",
        true,
        false,
        today,
        10,
        TaskStatus.COMPLETED,
        0,
        List.of(),
        List.of("习惯"),
        order += 1024L,
        atShanghai(today, 8, 50),
        atShanghai(today, 9, 2),
        atShanghai(today, 8, 45));

    // 2. 过去 13 天历史完成记录（构建真实的热力图深浅与 Q1-Q4 分布）
    int[] dailyCounts = {2, 3, 1, 4, 2, 0, 3, 2, 1, 3, 2, 4, 2};
    String[] sampleTitles = {
      "修复登录态刷新边界问题",
      "完善数据库 Flyway 迁移索引",
      "输出四象限交互走查清单",
      "代码评审并合并权限模块 PR",
      "跟进第三方接口限流回调",
      "梳理每周复盘指标口径",
      "清理本地冗余测试数据"
    };
    for (int offset = 1; offset <= dailyCounts.length; offset++) {
      LocalDate date = today.minusDays(offset);
      int count = dailyCounts[offset - 1];
      for (int i = 0; i < count; i++) {
        boolean important = (offset + i) % 3 != 0;
        boolean urgent = (offset + i) % 2 == 0;
        String title = sampleTitles[(offset * 3 + i) % sampleTitles.length];
        Instant doneAt = atShanghai(date, 11 + i * 2, 25);
        insertTask(
            userId,
            title,
            null,
            null,
            important,
            urgent,
            date,
            25,
            TaskStatus.COMPLETED,
            0,
            List.of(),
            important ? List.of("核心推进") : List.of("日常"),
            order += 1024L,
            doneAt.minusSeconds(1500),
            doneAt,
            atShanghai(date, 9, 0));
      }
    }

    // 3. 近 7 天真实专注会话（累计 135 分钟）
    insertFocus(userId, q1Today.getId(), "focus", 1500, 1500, true, atShanghai(today, 9, 30));
    insertFocus(userId, q2Today.getId(), "warmup", 120, 180, true, atShanghai(today, 10, 15));
    insertFocus(userId, null, "long", 2700, 2700, true, atShanghai(today.minusDays(1), 14, 0));
    insertFocus(userId, null, "focus", 1500, 1500, true, atShanghai(today.minusDays(2), 10, 30));
    insertFocus(userId, null, "focus", 1500, 1320, false, atShanghai(today.minusDays(3), 16, 0));
    insertFocus(userId, null, "focus", 1500, 1500, true, atShanghai(today.minusDays(5), 11, 0));

    // 4. 近期每日复盘 + 上周周复盘
    insertDailyReview(
        userId,
        today.minusDays(1),
        "上午先啃下了最难的数据库索引优化，保持了 45 分钟不被消息打断的深度专注。",
        "下午被两个临时沟通打断，自动化测试那项任务又顺延了一天。",
        "明天把卡住的测试任务拆成一个 2 分钟就能跑起来的小脚本，上午十点前先动起来。");
    insertDailyReview(
        userId,
        today.minusDays(2),
        "四象限清理得很彻底，把两件不重要也不紧急的杂事果断挪出了今日清单。",
        "晚上精力下降较快，阅读任务只读了一半。",
        "把阅读提前到午休后 20 分钟进行。");
    insertDailyReview(
        userId,
        today.minusDays(4),
        "完成了权限模块 PR 合并，接口错误码和测试覆盖率都达标。",
        "对大任务的耗时预估偏乐观，实际多花了一倍时间。",
        "超过 45 分钟的任务一律在开始前写清 2-3 条子任务。");

    LocalDate lastWeekMonday = WeeklyReviewService.normalizeWeekStart(today.minusWeeks(1));
    WeeklyReviewEntity weekly = new WeeklyReviewEntity();
    weekly.setUserId(userId);
    weekly.setWeekStart(lastWeekMonday);
    weekly.setHighlights("本周 Q2 重要不紧急任务完成占比显著提升，核心重构地基稳步推进，坚持写了 3 份每日复盘。");
    weekly.setBlockers("周三周四临时插入的 Q3 紧急杂事偏多，导致自动化测试任务连续顺延。");
    weekly.setNextWeekFocus("每天上午 9:30-11:00 锁定为 Q2 深度专注块；遇到躺超过 2 天的任务立刻用 AI 拆小步。");
    weeklyReviewMapper.insert(weekly);
  }

  private TaskEntity insertTask(
      Long userId,
      String title,
      String notes,
      String firstStep,
      boolean important,
      boolean urgent,
      LocalDate plannedDate,
      Integer estimateMinutes,
      TaskStatus status,
      int postponeCount,
      List<SubtaskDetails> subtasks,
      List<String> tags,
      long sortOrder,
      Instant startedAt,
      Instant completedAt,
      Instant createdAt) {
    TaskEntity task = new TaskEntity();
    task.setUserId(userId);
    task.setTitle(title);
    task.setNotes(notes);
    task.setFirstStep(firstStep);
    task.setImportant(important);
    task.setUrgent(urgent);
    task.setPlannedDate(plannedDate);
    task.setRepeatFreq("never");
    task.setEstimateMinutes(estimateMinutes);
    task.setReminderPreset("off");
    task.setDuePreset(plannedDate == null ? "none" : "exact");
    task.setSortOrder(sortOrder);
    task.setSubtasks(TaskJson.write(subtasks));
    task.setTags(TaskJson.write(tags));
    task.setDependsOn(TaskJson.write(List.of()));
    task.setStatus(status);
    task.setPostponeCount(postponeCount);
    task.setStartedAt(startedAt);
    task.setCompletedAt(completedAt);
    task.setCreatedAt(createdAt);
    task.setUpdatedAt(completedAt != null ? completedAt : createdAt);
    taskMapper.insert(task);
    return task;
  }

  private void insertFocus(
      Long userId,
      Long taskId,
      String mode,
      int plannedSeconds,
      int actualSeconds,
      boolean completed,
      Instant startedAt) {
    FocusSessionEntity session = new FocusSessionEntity();
    session.setUserId(userId);
    session.setTaskId(taskId);
    session.setMode(mode);
    session.setPlannedSeconds(plannedSeconds);
    session.setActualSeconds(actualSeconds);
    session.setCompleted(completed);
    session.setStartedAt(startedAt);
    session.setEndedAt(startedAt.plusSeconds(actualSeconds));
    focusSessionMapper.insert(session);
  }

  private void insertDailyReview(
      Long userId, LocalDate date, String wentWell, String obstacles, String tomorrowImprovement) {
    DailyReviewEntity review = new DailyReviewEntity();
    review.setUserId(userId);
    review.setReviewDate(date);
    review.setWentWell(wentWell);
    review.setObstacles(obstacles);
    review.setTomorrowImprovement(tomorrowImprovement);
    dailyReviewMapper.insert(review);
  }

  private Instant atShanghai(LocalDate date, int hour, int minute) {
    return date.atTime(LocalTime.of(hour, minute)).atZone(TaskService.BUSINESS_ZONE).toInstant();
  }
}
