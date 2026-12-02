package com.luminaquadrant.task;

import com.luminaquadrant.common.api.ApiException;
import java.util.List;
import org.springframework.http.HttpStatus;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

public final class TaskJson {

  private static final ObjectMapper MAPPER = new ObjectMapper();
  private static final TypeReference<List<SubtaskDetails>> SUBTASKS = new TypeReference<>() {};
  private static final TypeReference<List<String>> TAGS = new TypeReference<>() {};
  private static final TypeReference<List<Long>> DEPENDENCIES = new TypeReference<>() {};

  private TaskJson() {}

  public static List<SubtaskDetails> readSubtasks(String json) {
    return read(json, SUBTASKS, List.of());
  }

  public static List<String> readTags(String json) {
    return read(json, TAGS, List.of());
  }

  public static List<Long> readDependencies(String json) {
    return read(json, DEPENDENCIES, List.of());
  }

  public static String write(Object value) {
    try {
      return MAPPER.writeValueAsString(value);
    } catch (Exception error) {
      throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "TASK_JSON_ERROR", "任务详情保存失败");
    }
  }

  private static <T> T read(String json, TypeReference<T> type, T emptyValue) {
    if (json == null || json.isBlank()) return emptyValue;
    try {
      return MAPPER.readValue(json, type);
    } catch (Exception error) {
      throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "TASK_JSON_ERROR", "任务详情读取失败");
    }
  }
}
