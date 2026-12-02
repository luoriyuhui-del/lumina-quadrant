package com.luminaquadrant.task;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.util.List;

public record BatchCreateTasksRequest(
    @NotEmpty(message = "请至少提供一项任务") @Size(max = 10, message = "单次最多批量创建 10 项任务")
        List<@Valid CreateTaskRequest> items) {}
