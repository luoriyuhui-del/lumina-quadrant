# 项目协作约定

> 本文件、`docs/PROJECT_MEMORY.md` 与 `.agents/skills/` 属于本地协作配置，默认不进入公开仓库；面向外部读者的说明见 `docs/DEVELOPMENT.md`。

- 每次开始工作时，先阅读 `docs/PROJECT_MEMORY.md`，以其中的当前阶段、已确认决策和下一步为工作基线。
- 每次对话结束或完成一个明确阶段后，更新 `docs/PROJECT_MEMORY.md`，记录新增决策、完成内容、验证结果和下一步；不要只保存聊天摘要而遗漏实际文件变化。
- 已确认的需求与技术决策不得被聊天中的推测覆盖。需要变更时，先获得用户确认，再同步更新记忆文件。
- 项目级 Skills 位于 `.agents/skills/`。进行 UI/UX 设计时使用 `ui-ux-pro-max` 与 `hallmark`，并遵循现有技术栈和第一版范围。
- 新对话应从未完成的下一步继续，不重复询问记忆文件中已经确认的问题。
