import { X } from '@phosphor-icons/react'
import { Button } from './Button'

const rows: [string, string][] = [
  ['N', '把光标放进速记捕捉条'],
  ['Shift + N', '打开完整的新建表单'],
  ['Alt + 1…4', '跳到第 1~4 象限'],
  ['V', '切换网格 / 列表视图'],
  ['[', '收起 / 展开侧栏'],
  ['Enter', '在捕捉条里提交'],
  ['?', '打开 / 关闭这份说明'],
  ['Esc', '关闭说明或弹窗'],
  ['Tab', '在按钮与任务之间移动'],
]

export function ShortcutHelp({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  if (!open) return null

  return (
    <div
      className="help-layer"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <aside
        className="help-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcut-title"
      >
        <header className="help-drawer__head">
          <div>
            <p className="eyebrow">Keyboard</p>
            <h2 id="shortcut-title">快捷键</h2>
          </div>
          <Button
            variant="text"
            className="icon-button"
            onClick={onClose}
            aria-label="关闭快捷键帮助"
          >
            <X size={16} aria-hidden="true" />
          </Button>
        </header>

        <div className="help-list">
          {rows.map(([key, label]) => (
            <div className="help-row" key={key}>
              <span>{label}</span>
              <kbd>{key}</kbd>
            </div>
          ))}
        </div>

        <div className="help-note">
          <p>
            拖拽任务卡可以在四个格子间移动；不想用鼠标时，卡片左下角的下拉框也能换象限。
          </p>
          <p>判据写在每格标题下面——放不进那句话的事，多半不该放进那一格。</p>
        </div>
      </aside>
    </div>
  )
}
