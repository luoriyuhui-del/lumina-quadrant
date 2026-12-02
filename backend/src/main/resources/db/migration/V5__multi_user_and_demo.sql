-- 多用户展示名与一键体验 Demo 沙盒支持
ALTER TABLE users
    ADD COLUMN display_name VARCHAR(64) NULL AFTER username,
    ADD COLUMN is_demo BOOLEAN NOT NULL DEFAULT FALSE AFTER password_hash,
    ADD COLUMN demo_expires_at TIMESTAMP(6) NULL AFTER is_demo;

CREATE INDEX idx_users_demo_expires
    ON users (is_demo, demo_expires_at);
