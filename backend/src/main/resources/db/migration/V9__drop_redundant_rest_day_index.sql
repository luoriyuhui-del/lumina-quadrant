-- 移除 V8 中与唯一索引 uk_rest_days_user_date 重复的普通索引（不修改历史迁移脚本，确保 Flyway checksum 兼容）
ALTER TABLE rest_days DROP INDEX idx_rest_days_user_date;
