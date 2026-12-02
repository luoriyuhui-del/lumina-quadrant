-- 第一步：一个能在两分钟内开始的物理动作，用来治「任务太大所以迟迟不动」
ALTER TABLE tasks
    ADD COLUMN first_step VARCHAR(200) NULL AFTER notes;
