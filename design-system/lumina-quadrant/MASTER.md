# Lumina Quadrant Design System

## Product direction

Personal productivity web app for daily execution. Editorial, exact and expressive. The full-page quadrant Kanban is the signature object, using Duckly's four-column/card-region model as a reference without copying its theme. Use real API data only; no marketing metrics, stock photography or decorative illustrations.

## Theme

Hallmark Editorial, dealt 1/3 on 2026-10-27. App-screen scope overrides marketing patterns from generic productivity searches.

- Warm charcoal surfaces, soft off-white ink, one lighter terracotta accent. No pure-black canvas or pure-white body text.
- Square corners, heavy ink rules and hairlines. No shadows or nested cards. Grid/radial gradients are limited to the board's tokenized background texture and low-luminance glow.
- Capsule geometry is scoped to the board and task drawer's primary/create actions through `--radius-pill`; other controls remain square.
- Accent below 5% of a viewport: primary action, current selection, focus and one chart series.
- Loading, empty, error and full states are required for every remote region.

## Color tokens

Use `frontend/src/styles/tokens.css` as the executable source of truth.

- Paper: `--color-paper`, `--color-paper-2`, `--color-paper-3`.
- Text: `--color-ink`, `--color-ink-2`, `--color-muted`.
- Rules: `--color-rule`, `--color-rule-2`, `--rule-hair`, `--rule-heavy`.
- Signal: `--color-accent`, `--color-accent-ink`, `--color-focus`.
- State: `--color-error`, `--color-success`.
- Board: `--color-matrix-*` and `--color-quadrant-*`.

No color literals outside the token block. Body text contrast is at least 4.5:1; focus, icons and control boundaries at least 3:1.

## Typography

- Display and figures: Bricolage Grotesque 800, condensed width 75, lining tabular numerals for data.
- Reading text: Source Serif 4 400 with Chinese serif fallbacks.
- Labels and controls: display face 500, sentence case, untracked.
- Chinese fallbacks are declared in `--font-display` and `--font-body`.
- Body text is at least 16px. Data uses tabular numerals. No monospace costume or tracked-capital labels.

## Spacing and surfaces

Use the generated 4/8px scale from `--space-3xs` through `--space-4xl`. One capped container, gutters at generated breakpoints, no horizontal scrolling.

The `/tasks` desktop board fills the remaining viewport below navigation and filters. Four independent card regions use a Q1/Q3, Q2/Q4 visual grid; each has a fixed title/create header and its own vertically scrolling task container. The DOM and phone order is Q1/Q2/Q3/Q4. Phones use natural page flow with no nested task-list scrolling.

## Controls

- One filled primary action per view; secondary actions are outlined or typographic. Board and drawer create/primary actions may use the capsule radius.
- App controls are 32–40px visually with at least 44px hit area; primary forms may use 48px.
- Every control covers default, hover, instant focus-visible, active, disabled, loading, error and real success where applicable.
- Native inputs, selects, checkboxes and dialogs are preferred. Labels remain visible; errors link through `aria-describedby`.
- Task create/edit uses a right-side, full-height native modal dialog with a scrolling body and reachable header/footer. Escape and keyboard focus remain usable.
- Dragging uses `@dnd-kit` with activation constraints, a visible target, optimistic update and failure rollback. A quadrant select and keyboard sorting provide non-drag alternatives.
- Destructive actions require confirmation. Disable submit only during a request.

## Motion

Use transform or opacity with shared durations and easing. The board may use one short quadrant entrance, drag feedback and a right-drawer entrance; filtering and data refreshes do not replay orchestration. Other pages remain state-only. Every animation respects `prefers-reduced-motion`; content is visible by default.

## Task content

Cards show real status, planned date, estimate, subtask progress, tags and dependency count. The drawer exposes all persisted fields. Repeat/reminder are configuration only in the current stage: no recurring task generation or notification delivery. Dependencies are validated and displayed but do not block task actions.

## Data visualization

Use inline SVG generated from real data. Completion count and completion rate use separate charts because their units differ. One terracotta series, neutral text, solid hairline grids, zero baseline and tabular numerals. Include a visible data table and keyboard-readable daily values. Never use dual axes, pie charts, gauge walls or invented trend arrows.

## Responsive and access

Verify 375, 768, 1280, 1440 and 1920px. Mobile navigation is an accessible disclosure with Escape and focus return. Long titles wrap without pushing actions off-screen. Filters, review date and trend window live in the URL. No information is conveyed by color alone. Dragging and swipe-only interactions always have button/keyboard alternatives.
