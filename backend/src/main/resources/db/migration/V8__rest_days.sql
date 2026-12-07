-- 今日休整模式记录表：记录用户主动休息充电的日期，免受逾期焦虑打扰并在趋势热力图与 AI 复盘中温和体现
CREATE TABLE rest_days (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    rest_date DATE NOT NULL,
    note VARCHAR(255) NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_rest_days_user_date (user_id, rest_date),
    KEY idx_rest_days_user_date (user_id, rest_date),
    CONSTRAINT fk_rest_days_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
