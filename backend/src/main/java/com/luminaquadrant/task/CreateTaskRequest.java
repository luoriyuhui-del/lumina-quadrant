package com.luminaquadrant.task;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;

public record CreateTaskRequest(
    @NotBlank(message = "任务标题不能为空") @Size(max = 200, message = "任务标题不能超过 200 个字符") String title,
    @Size(max = 5000, message = "备注不能超过 5000 个字符") String notes,
    @Size(max = 200, message = "第一步不能超过 200 个字符") String firstStep,
    @NotNull(message = "必须指定任务是否重要") Boolean important,
    @NotNull(message = "必须指定任务是否紧急") Boolean urgent,
    LocalDate plannedDate,
    @Valid RepeatDetails repeat,
    @Size(max = 50, message = "子任务数量不能超过 50 项") List<@Valid SubtaskDetails> subtasks,
    @Min(value = 1, message = "预计耗时至少为 1 分钟") @Max(value = 1440, message = "预计耗时不能超过 1440 分钟")
        Integer estimateMinutes,
    @Valid ReminderDetails reminder,
    @Valid DueDetails due,
    @Size(max = 10, message = "标签最多 10 个") List<String> tags,
    @Size(max = 50, message = "依赖任务数量不能超过 50 项") List<Long> dependsOn) {

  public CreateTaskRequest(
      String title, String notes, Boolean important, Boolean urgent, LocalDate plannedDate) {
    this(
        title,
        notes,
        null,
        important,
        urgent,
        plannedDate,
        null,
        null,
        null,
        null,
        null,
        null,
        null);
  }
}
