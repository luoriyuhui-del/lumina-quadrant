-- 重复任务的系列标识：并发补生成时靠它做唯一约束，避免同一秒生成两条
ALTER TABLE tasks ADD COLUMN series_key VARCHAR(64) NULL AFTER repeat_freq;

-- 历史数据按「同名 + 同频率」归为一条链，取最早那条的 id 当键
UPDATE tasks t
JOIN (
    SELECT MIN(id) AS first_id, title, repeat_freq
    FROM tasks
    WHERE repeat_freq <> 'never'
    GROUP BY title, repeat_freq
) g ON t.title = g.title AND t.repeat_freq = g.repeat_freq
SET t.series_key = CONCAT('s', g.first_id)
WHERE t.repeat_freq <> 'never';

-- 同一条链、同一天只允许存在一份。NULL 不参与唯一性判断，所以普通任务不受影响
CREATE UNIQUE INDEX uk_task_series_day ON tasks (user_id, series_key, planned_date);
