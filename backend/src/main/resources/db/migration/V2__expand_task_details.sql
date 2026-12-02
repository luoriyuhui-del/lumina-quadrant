ALTER TABLE tasks
    ADD COLUMN repeat_freq VARCHAR(16) NOT NULL DEFAULT 'never' AFTER planned_date,
    ADD COLUMN estimate_minutes INT UNSIGNED NULL AFTER repeat_freq,
    ADD COLUMN reminder_preset VARCHAR(16) NOT NULL DEFAULT 'off' AFTER estimate_minutes,
    ADD COLUMN reminder_minutes_before INT UNSIGNED NULL AFTER reminder_preset,
    ADD COLUMN reminder_notify_at TIMESTAMP(6) NULL AFTER reminder_minutes_before,
    ADD COLUMN due_preset VARCHAR(16) NOT NULL DEFAULT 'none' AFTER reminder_notify_at,
    ADD COLUMN due_time TIME NULL AFTER due_preset,
    ADD COLUMN sort_order BIGINT NOT NULL DEFAULT 0 AFTER due_time,
    ADD COLUMN subtasks JSON NULL AFTER sort_order,
    ADD COLUMN tags JSON NULL AFTER subtasks,
    ADD COLUMN depends_on JSON NULL AFTER tags;

UPDATE tasks SET sort_order = id * 1024;
UPDATE tasks SET due_preset = 'exact' WHERE planned_date IS NOT NULL;

CREATE INDEX idx_tasks_user_quadrant_order
    ON tasks (user_id, important, urgent, sort_order);
