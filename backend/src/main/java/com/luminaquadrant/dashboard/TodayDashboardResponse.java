package com.luminaquadrant.dashboard;

import com.luminaquadrant.ai.dto.MorningBriefingResponse;
import com.luminaquadrant.restday.RestDayResponse;
import com.luminaquadrant.review.DailyReviewResponse;
import com.luminaquadrant.statistics.TrendsResponse;
import com.luminaquadrant.task.TaskResponse;
import com.luminaquadrant.task.TodayTasksResponse;
import java.time.LocalDate;
import java.util.List;

/** 今日工作台 BFF 聚合载荷：一次 HTTP 请求替代原本 6 个并发零散查询，彻底消除今日页接口风暴与全量任务拉取。 */
public record TodayDashboardResponse(
    LocalDate date,
    TodayTasksResponse today,
    List<TaskResponse> fallbackCandidates,
    List<TaskResponse> recentCompleted,
    TrendsResponse trends7d,
    DailyReviewResponse yesterdayReview,
    RestDayResponse restDay,
    MorningBriefingResponse morningBriefing) {}
