package com.luminaquadrant.task;

import com.luminaquadrant.auth.OwnerPrincipal;
import com.luminaquadrant.common.api.IdempotencyService;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.List;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.core.type.TypeReference;

@RestController
@RequestMapping("/api/tasks")
public class TaskController {

  private static final TypeReference<List<TaskResponse>> TASK_LIST_TYPE = new TypeReference<>() {};

  private final TaskService taskService;
  private final IdempotencyService idempotencyService;

  @Autowired
  public TaskController(
      TaskService taskService, ObjectProvider<IdempotencyService> idempotencyServiceProvider) {
    this(taskService, idempotencyServiceProvider.getIfAvailable());
  }

  public TaskController(TaskService taskService) {
    this(taskService, (IdempotencyService) null);
  }

  TaskController(TaskService taskService, IdempotencyService idempotencyService) {
    this.taskService = taskService;
    this.idempotencyService = idempotencyService;
  }

  @GetMapping
  public ResponseEntity<List<TaskResponse>> list(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @RequestParam(required = false) TaskStatus status,
      @RequestParam(required = false) Quadrant quadrant,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
          LocalDate plannedDate,
      @RequestParam(required = false) Integer limit) {
    return ResponseEntity.ok(
        taskService.list(principal.getId(), status, quadrant, plannedDate, limit));
  }

  @GetMapping("/page")
  public ResponseEntity<TaskPageResponse> listPage(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @RequestParam(required = false) TaskStatus status,
      @RequestParam(required = false) Quadrant quadrant,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
          LocalDate plannedDate,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "50") int size) {
    return ResponseEntity.ok(
        taskService.listPage(principal.getId(), status, quadrant, plannedDate, page, size));
  }

  @PostMapping
  public ResponseEntity<TaskResponse> create(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @RequestHeader(value = IdempotencyService.HEADER_NAME, required = false)
          String idempotencyKey,
      @Valid @RequestBody CreateTaskRequest request) {
    TaskResponse created =
        idempotencyService == null
            ? taskService.create(principal.getId(), request)
            : idempotencyService.execute(
                principal.getId(),
                "task:create",
                idempotencyKey,
                TaskResponse.class,
                () -> taskService.create(principal.getId(), request));
    return ResponseEntity.status(HttpStatus.CREATED).body(created);
  }

  @PostMapping("/batch")
  public ResponseEntity<List<TaskResponse>> batchCreate(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @RequestHeader(value = IdempotencyService.HEADER_NAME, required = false)
          String idempotencyKey,
      @Valid @RequestBody BatchCreateTasksRequest request) {
    List<TaskResponse> created =
        idempotencyService == null
            ? taskService.batchCreate(principal.getId(), request)
            : idempotencyService.execute(
                principal.getId(),
                "task:batch",
                idempotencyKey,
                TASK_LIST_TYPE,
                () -> taskService.batchCreate(principal.getId(), request));
    return ResponseEntity.status(HttpStatus.CREATED).body(created);
  }

  @PostMapping("/recurring/roll")
  public ResponseEntity<RecurringRollResponse> rollRecurring(
      @AuthenticationPrincipal OwnerPrincipal principal) {
    int spawned = taskService.rollRecurringTasksForUser(principal.getId());
    return ResponseEntity.ok(new RecurringRollResponse(spawned, taskService.currentBusinessDate()));
  }

  @GetMapping("/today")
  public ResponseEntity<TodayTasksResponse> today(
      @AuthenticationPrincipal OwnerPrincipal principal) {
    return ResponseEntity.ok(taskService.today(principal.getId()));
  }

  @GetMapping("/{id}")
  public ResponseEntity<TaskResponse> get(
      @AuthenticationPrincipal OwnerPrincipal principal, @PathVariable Long id) {
    return ResponseEntity.ok(taskService.get(principal.getId(), id));
  }

  // 同时兼容 Web 端 PATCH 与微信小程序原生 PUT（部分微信基础库不支持 PATCH）
  @RequestMapping(
      value = "/{id}",
      method = {RequestMethod.PATCH, RequestMethod.PUT})
  public ResponseEntity<TaskResponse> update(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @PathVariable Long id,
      @Valid @RequestBody UpdateTaskRequest request) {
    return ResponseEntity.ok(taskService.update(principal.getId(), id, request));
  }

  @PostMapping("/{id}/move")
  public ResponseEntity<TaskResponse> move(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @PathVariable Long id,
      @Valid @RequestBody MoveTaskRequest request) {
    return ResponseEntity.ok(taskService.move(principal.getId(), id, request));
  }

  @DeleteMapping("/{id}")
  public ResponseEntity<Void> delete(
      @AuthenticationPrincipal OwnerPrincipal principal, @PathVariable Long id) {
    taskService.delete(principal.getId(), id);
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/{id}/start")
  public ResponseEntity<TaskResponse> start(
      @AuthenticationPrincipal OwnerPrincipal principal, @PathVariable Long id) {
    return ResponseEntity.ok(taskService.start(principal.getId(), id));
  }

  @PostMapping("/{id}/stop")
  public ResponseEntity<TaskResponse> stop(
      @AuthenticationPrincipal OwnerPrincipal principal, @PathVariable Long id) {
    return ResponseEntity.ok(taskService.stop(principal.getId(), id));
  }

  @PostMapping("/{id}/complete")
  public ResponseEntity<TaskResponse> complete(
      @AuthenticationPrincipal OwnerPrincipal principal, @PathVariable Long id) {
    return ResponseEntity.ok(taskService.complete(principal.getId(), id));
  }

  @PostMapping("/{id}/cancel")
  public ResponseEntity<TaskResponse> cancel(
      @AuthenticationPrincipal OwnerPrincipal principal, @PathVariable Long id) {
    return ResponseEntity.ok(taskService.cancel(principal.getId(), id));
  }

  @PostMapping("/{id}/postpone")
  public ResponseEntity<TaskResponse> postpone(
      @AuthenticationPrincipal OwnerPrincipal principal, @PathVariable Long id) {
    return ResponseEntity.ok(taskService.postpone(principal.getId(), id));
  }

  @PostMapping("/{id}/reopen")
  public ResponseEntity<TaskResponse> reopen(
      @AuthenticationPrincipal OwnerPrincipal principal, @PathVariable Long id) {
    return ResponseEntity.ok(taskService.reopen(principal.getId(), id));
  }
}
