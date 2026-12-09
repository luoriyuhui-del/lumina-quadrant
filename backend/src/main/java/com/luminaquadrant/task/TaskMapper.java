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

  @Insert(
      """
      <script>
      INSERT INTO tasks (
        user_id, title, notes, first_step, important, urgent, planned_date,
        repeat_freq, series_key, estimate_minutes, reminder_preset,
        reminder_minutes_before, reminder_notify_at, due_preset, due_time,
        sort_order, subtasks, tags, depends_on, status, postpone_count
      ) VALUES
      <foreach collection="items" item="t" separator=",">
        (
          #{t.userId}, #{t.title}, #{t.notes}, #{t.firstStep}, #{t.important}, #{t.urgent},
          #{t.plannedDate}, #{t.repeatFreq}, #{t.seriesKey}, #{t.estimateMinutes},
          #{t.reminderPreset}, #{t.reminderMinutesBefore}, #{t.reminderNotifyAt},
          #{t.duePreset}, #{t.dueTime}, #{t.sortOrder}, #{t.subtasks}, #{t.tags},
          #{t.dependsOn}, #{t.status}, #{t.postponeCount}
        )
      </foreach>
      </script>
      """)
  @Options(useGeneratedKeys = true, keyProperty = "id")
  int insertBatch(@Param("items") List<TaskEntity> items);

  @Select(
      "SELECT DISTINCT user_id FROM tasks WHERE repeat_freq <> 'never' AND status <> 'CANCELLED' AND planned_date IS NOT NULL")
  List<Long> selectDistinctRecurringUserIds();
}
