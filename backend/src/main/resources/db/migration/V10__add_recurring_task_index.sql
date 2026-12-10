-- 为每日重复任务调度器的游标扫描提供覆盖索引，避免全表扫描
CREATE INDEX idx_tasks_recurring_active ON tasks (repeat_freq, status, user_id);
