package com.luminaquadrant.task;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import java.util.List;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface TaskMapper extends BaseMapper<TaskEntity> {

  // 单集合参数（不使用 @Param）时，MyBatis 会把参数本身当作可赋键的集合，
  // useGeneratedKeys 才能稳定把自增主键回填到每个元素；若改成 @Param("items")，
  // 参数会被包装成 ParamMap，keyProperty 需要写成 "items.id" 才可能生效，跨版本行为不确定。
  @Insert(
      """
      <script>
      INSERT INTO tasks (
        user_id, title, notes, first_step, important, urgent, planned_date,
        repeat_freq, series_key, estimate_minutes, reminder_preset,
        reminder_minutes_before, reminder_notify_at, due_preset, due_time,
        sort_order, subtasks, tags, depends_on, status, postpone_count,
        created_at, updated_at
      ) VALUES
      <foreach collection="list" item="t" separator=",">
        (
          #{t.userId}, #{t.title}, #{t.notes}, #{t.firstStep}, #{t.important}, #{t.urgent},
          #{t.plannedDate}, #{t.repeatFreq}, #{t.seriesKey}, #{t.estimateMinutes},
          #{t.reminderPreset}, #{t.reminderMinutesBefore}, #{t.reminderNotifyAt},
          #{t.duePreset}, #{t.dueTime}, #{t.sortOrder}, #{t.subtasks}, #{t.tags},
          #{t.dependsOn}, #{t.status}, #{t.postponeCount},
          #{t.createdAt}, #{t.updatedAt}
        )
      </foreach>
      </script>
      """)
  @Options(useGeneratedKeys = true, keyProperty = "id")
  int insertBatch(List<TaskEntity> items);

  @Select(
      "SELECT DISTINCT user_id FROM tasks WHERE repeat_freq <> 'never' AND status <> 'CANCELLED' AND planned_date IS NOT NULL")
  List<Long> selectDistinctRecurringUserIds();

  @Select(
      "SELECT DISTINCT user_id FROM tasks WHERE repeat_freq <> 'never' AND status <> 'CANCELLED' AND planned_date IS NOT NULL AND user_id > #{lastUserId} ORDER BY user_id ASC LIMIT #{limit}")
  List<Long> selectDistinctRecurringUserIdsAfter(
      @Param("lastUserId") long lastUserId, @Param("limit") int limit);
}
