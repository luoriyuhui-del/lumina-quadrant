<template>
  <view class="task-swipe-wrap">
    <wd-swipe-action v-model="swipeStatus" :disabled="isClosed">
      <view
        class="task-card bento-card"
        :class="[`task-card--${task.quadrant}`, { 'is-closed': isClosed }]"
      >
        <view class="task-card__main">
          <view
            class="check-circle tap-scale"
            :class="{ 'is-done': task.status === 'COMPLETED' }"
            role="button"
            :aria-label="isClosed ? `重新打开 ${task.title}` : `完成 ${task.title}`"
            @tap.stop="toggleComplete"
          >
            <wd-icon
              v-if="task.status === 'COMPLETED'"
              name="check"
              size="13px"
              color="#ffffff"
            />
          </view>

          <view class="task-card__body">
            <view class="task-card__top">
              <text class="task-card__title">{{ task.title }}</text>
              <view
                v-if="!isClosed"
                class="focus-chip tap-scale"
                @tap.stop="$emit('focus', task)"
              >
                <wd-icon name="clock" size="12px" color="var(--brand)" />
                <text>专注</text>
              </view>
              <view
                v-else
                class="reopen-chip tap-scale"
                @tap.stop="runAction('reopen')"
              >
                <text>恢复</text>
              </view>
            </view>

            <view v-if="task.firstStep" class="first-step-pill">
              <text class="first-step-pill__arrow">▸</text>
              <text class="first-step-pill__text">{{ task.firstStep }}</text>
            </view>

            <view class="task-card__meta">
              <text class="q-badge" :class="`q-badge--${task.quadrant}`">
                {{ task.quadrant }}
              </text>
              <text class="meta-item">{{ formatCnDate(task.plannedDate) }}</text>
              <text v-if="task.estimateMinutes" class="meta-item num">
                {{ task.estimateMinutes }}m
              </text>
              <text v-if="task.subtasks.length > 0" class="meta-item num">
                子任务 {{ doneSubtasks }}/{{ task.subtasks.length }}
              </text>
              <text v-if="(task.postponeCount ?? 0) > 0" class="meta-item meta-warn num">
                顺延 {{ task.postponeCount }} 次
              </text>
            </view>

            <view
              v-if="isStuck"
              class="stuck-pill tap-scale"
              @tap.stop="$emit('unstuck', task)"
            >
              <wd-icon name="tips" size="13px" color="var(--q3)" />
              <text class="stuck-pill__text">
                {{ stuckLabel }} · AI 帮我拆一步
              </text>
            </view>
          </view>
        </view>
      </view>

      <template #right>
        <view class="swipe-actions">
          <view class="swipe-btn swipe-btn--quad tap-scale" @tap="openMove">
            <wd-icon name="view-module" size="16px" color="var(--q2)" />
            <text class="swipe-btn__label">换象限</text>
          </view>
          <view
            class="swipe-btn swipe-btn--postpone tap-scale"
            @tap="handleSwipeAction('postpone')"
          >
            <wd-icon name="time" size="16px" color="var(--q3)" />
            <text class="swipe-btn__label">顺延</text>
          </view>
          <view
            class="swipe-btn swipe-btn--done tap-scale"
            @tap="handleSwipeAction('complete')"
          >
            <wd-icon name="check" size="16px" color="var(--success)" />
            <text class="swipe-btn__label">完成</text>
          </view>
        </view>
      </template>
    </wd-swipe-action>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { luminaApi } from '@/api/lumina'
import type { Task } from '@/api/types'
import { formatCnDate, stuckDaysOf } from '@/utils/dates'

const props = defineProps<{
  task: Task
}>()

const emit = defineEmits<{
  changed: []
  focus: [task: Task]
  unstuck: [task: Task]
  move: [task: Task]
}>()

const busy = ref(false)
const swipeStatus = ref<'left' | 'close' | 'right'>('close')
const isClosed = computed(
  () => props.task.status === 'COMPLETED' || props.task.status === 'CANCELLED',
)
const doneSubtasks = computed(
  () => props.task.subtasks.filter((item) => item.done).length,
)
const days = computed(() =>
  props.task.status === 'TODO' ? stuckDaysOf(props.task.createdAt) : 0,
)
const postpones = computed(() => props.task.postponeCount ?? 0)
const isStuck = computed(
  () => props.task.status === 'TODO' && (days.value >= 3 || postpones.value >= 2),
)
const stuckLabel = computed(() => {
  if (days.value >= 3 && postpones.value >= 2) {
    return `躺了 ${days.value} 天 · 顺延 ${postpones.value} 次`
  }
  if (postpones.value >= 2) return `已顺延 ${postpones.value} 次`
  return `已停留 ${days.value} 天`
})

async function runAction(action: 'complete' | 'postpone' | 'reopen') {
  if (busy.value) return
  busy.value = true
  try {
    await luminaApi.taskAction(props.task.id, action)
    uni.showToast({
      title: action === 'complete' ? '已完成' : action === 'postpone' ? '已顺延到明天' : '已恢复待办',
      icon: 'none',
    })
    emit('changed')
  } catch (err) {
    uni.showToast({
      title: err instanceof Error ? err.message : '操作失败',
      icon: 'none',
    })
  } finally {
    busy.value = false
  }
}

function toggleComplete() {
  if (isClosed.value) {
    void runAction('reopen')
  } else {
    void runAction('complete')
  }
}

function handleSwipeAction(action: 'complete' | 'postpone') {
  swipeStatus.value = 'close'
  void runAction(action)
}

function openMove() {
  swipeStatus.value = 'close'
  emit('move', props.task)
}
</script>

<style scoped lang="scss">
.task-swipe-wrap {
  margin-bottom: 10px;
  border-radius: var(--radius-card);
  overflow: hidden;
  background: transparent;
}

.task-card {
  padding: 13px 14px;
  border-left: 3px solid transparent;
}

.task-card--Q1 {
  border-left-color: var(--q1);
}
.task-card--Q2 {
  border-left-color: var(--q2);
}
.task-card--Q3 {
  border-left-color: var(--q3);
}
.task-card--Q4 {
  border-left-color: var(--q4);
}

.task-card.is-closed {
  opacity: 0.62;
}

.task-card__main {
  display: flex;
  align-items: flex-start;
  gap: 11px;
}

.check-circle {
  width: 24px;
  height: 24px;
  margin-top: 1px;
  border-radius: 999px;
  border: 2px solid var(--border-strong);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
}

.check-circle.is-done {
  background: var(--success);
  border-color: var(--success);
}

.task-card__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.task-card__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.task-card__title {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
  line-height: 1.4;
  word-break: break-word;
}

.task-card.is-closed .task-card__title {
  text-decoration: line-through;
  color: var(--text-muted);
}

.focus-chip,
.reopen-chip {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: var(--brand-soft);
  color: var(--brand);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}

.reopen-chip {
  background: var(--bg-subtle);
  color: var(--text-secondary);
}

.first-step-pill {
  display: flex;
  align-items: baseline;
  gap: 5px;
  padding: 6px 9px;
  border-radius: var(--radius-sm);
  background: var(--bg-subtle);
  font-size: 12.5px;
  color: var(--text-secondary);
  line-height: 1.45;
}

.first-step-pill__arrow {
  color: var(--brand);
  font-size: 11px;
}

.task-card__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}

.q-badge {
  padding: 2px 7px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
}

.q-badge--Q1 {
  background: var(--q1-bg);
  color: var(--q1);
}
.q-badge--Q2 {
  background: var(--q2-bg);
  color: var(--q2);
}
.q-badge--Q3 {
  background: var(--q3-bg);
  color: var(--q3);
}
.q-badge--Q4 {
  background: var(--q4-bg);
  color: var(--q4);
}

.meta-item {
  font-size: 12px;
  color: var(--text-muted);
}

.meta-warn {
  color: var(--q3);
  font-weight: 500;
}

.stuck-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  align-self: flex-start;
  padding: 5px 10px;
  border-radius: var(--radius-pill);
  background: var(--q3-bg);
  border: 1px solid var(--q3-border);
  cursor: pointer;
}

.stuck-pill__text {
  font-size: 12px;
  font-weight: 600;
  color: var(--q3);
}

.swipe-actions {
  display: flex;
  align-items: stretch;
  gap: 6px;
  height: 100%;
  padding: 2px 2px 2px 8px;
  background: var(--bg-canvas);
}

.swipe-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 58px;
  border-radius: var(--radius-md);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  transition:
    transform 160ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 160ms ease,
    opacity 160ms ease;
}

.swipe-btn:active {
  transform: scale(0.94);
}

.swipe-btn__label {
  line-height: 1.1;
}

.swipe-btn--quad {
  background: var(--q2-bg);
  color: var(--q2);
  border: 1px solid var(--q2-border);
}

.swipe-btn--postpone {
  background: var(--warning-soft);
  color: var(--q3);
  border: 1px solid var(--q3-border);
}

.swipe-btn--done {
  background: var(--success-soft);
  color: var(--success);
  border: 1px solid rgba(16, 185, 129, 0.28);
}
</style>
