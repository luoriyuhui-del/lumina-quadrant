# Lumina Quadrant 2.0 Design System

## Product Direction

Open-source, full-stack AI personal productivity workbench centered on daily execution and anti-procrastination: **AI Capture & Triage → Today Execution (2-min First Step + Focus) → AI Daily/Weekly Reflection → Trends Feedback**. Editorial, calm, exact, and expressive. Use real API data only; no marketing noise, stock photography, or flashy neon gradients.

## Theme (Single Source of Truth)

**Ink Editorial (Dark default) & Paper (Light)** — `frontend/src/styles/tokens.css` is the executable source of truth.

- **Ink (Dark)**: Warm charcoal canvas (`#201e1c`), layered paper panels (`#2a2926` / `#33322e`), soft off-white ink (`#f2efe7`), calm slate-blue accent (`#9cc7e8`), and warm parchment-gold AI marginalia (`#c9b58c`).
- **Paper (Light)**: Warm rice-paper canvas (`#f2eee4`), elevated cream panels (`#fbf8f1`), deep espresso ink (`#221f18`), deep ocean-ink accent (`#2f6a8d`), and fountain-pen sepia AI marginalia (`#7c5628`).
- **Four Quadrants**: Distinct, accessible semantic tints (`--q1` crimson, `--q2` slate blue, `--q3` amber, `--q4` warm neutral) paired with explicit text labels (never color alone).
- **Editorial Marginalia (AI Visual Language)**: All AI features render as restrained paper margin notes (`2px` `--color-ai` left border, subtle `--color-ai-bg` surface, clear `AI 建议 · 需确认` or `演示引擎` provenance badge). Never overwrite user-authored input silently.

## Typography

- **Display / Editorial Headings**: `--font-display` serif stack (`Iowan Old Style`, `Source Han Serif SC`, `Noto Serif SC`, `Georgia`).
- **Body & UI Controls**: `--font-body` clean sans stack (`Inter`, `PingFang SC`, `Microsoft YaHei`, `system-ui`).
- **Tabular Figures**: All counts, rates, timers, and dates use `font-variant-numeric: tabular-nums`.

## UX & Accessibility Discipline (`ui-ux-pro-max`)

1. **Contrast & Focus**: Minimum 4.5:1 text contrast in both themes; visible `2px` focus ring (`outline: 2px solid var(--color-focus); outline-offset: 2px`).
2. **Chinese IME Guard (P0)**: Any Enter-key submission (`CaptureBar`, `StuckPrompt`) must guard `isComposing || keyCode === 229` and ignore `repeat`, preserving `Shift+Enter` and explicit submit buttons.
3. **Dragging Movements (WCAG 2.2 AA)**: Board drag-and-drop always retains single-pointer and keyboard alternatives (quadrant `<select>`, move actions, `KeyboardSensor`).
4. **Forms & Streaming**: Never pre-disable submit buttons before validation; disable only during in-flight requests with loading state. Multi-second AI generation streams incrementally via SSE with stable layout and `aria-busy`.
5. **Icons & Motion**: Uniform Phosphor SVG icons (`aria-hidden="true"` when decorative; `aria-label` on icon-only buttons). Never use emojis as UI icons. Crisp 150–220ms transitions; no overshoot `back.out` curves on data tables; honor `prefers-reduced-motion: reduce`.
6. **Charts & Heatmaps**: Inline SVG with deduplicated integer Y-axis ticks, keyboard-focusable points, visible data table, and theme-matched custom thin scrollbars on narrow viewports.
