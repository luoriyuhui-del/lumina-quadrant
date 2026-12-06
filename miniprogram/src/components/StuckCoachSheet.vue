<template>
  <view v-if="ui.stuckTask" class="sheet-mask">
    <view class="sheet-backdrop" @tap="close" />
    <view class="sheet-panel">
      <view class="sheet-handle" />
      <view class="coach-head">
        <view class="coach-badge">
          <wd-icon name="star-on" size="14px" color="var(--ai-accent)" />
          <text>{{ coach?.engineMode === 'LIVE' ? 'AI 拖延急救教练' : '演示引擎急救教练' }}</text>
        </view>
        <view class="sheet-close" @tap="close">
          <wd-icon name="close" size="18px" color="var(--text-muted)" />
        </view>
      </view>

      <text class="coach-task-title">{{ ui.stuckTask.title }}</text>

      <view v-if="loading" class="coach-loading">
        <text>正在诊断卡点并拆解 2 分钟第一步…</text>
      </view>

      <view v-else-if="coach" class="coach-body">
        <view class="ai-card coach-diagnosis">
          <text>{{ coach.diagnosis }}</text>
        </view>

        <ExpandableStack
          title="挑一个「2 分钟第一步」写入任务"
          :count="coach.microSteps.length"
          :default-expanded="false"
        >
          <template #default="{ expanded }">
            <view class="step-list">
              <view
                v-for="(step, idx) in coach.microSteps"
                :key="idx"
                class="step-item tap-scale"
                :class="{ 'step-item--folded': !expanded && idx > 0 }"
                :style="{ zIndex: coach.microSteps.length - idx }"
                @tap="applyStep(step)"
              >
                <text class="step-item__text">▸ {{ step }}</text>
                <text class="step-item__cta">设为第一步</text>
              </view>
            </view>
          </template>
        </ExpandableStack>

        <button
          v-if="coach.suggestedSubtasks.length > 0"
          class="pill-btn pill-btn--soft full-btn tap-scale"
          :disabled="busy"
          @tap="applySubtasks"
        >
          一键加入 {{ coach.suggestedSubtasks.length }} 条子任务
        </button>

        <view class="strategy-box">
          <text class="strategy-box__reason">{{ coach.strategicReason }}</text>
          <button
            class="pill-btn pill-btn--primary full-btn tap-scale"
            :disabled="busy"
            @tap="applyStrategy"
          >
            {{ strategyLabel }}
          </button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { luminaApi } from '@/api/lumina'
import ExpandableStack from '@/components/ExpandableStack.vue'
import type { StrategicAction, UnstuckResponse } from '@/api/types'
import { useTaskStore } from '@/stores/tasks'
import { useUiStore } from '@/stores/ui'

const emit = defineEmits<{
  changed: []
}>()

const ui = useUiStore()
const taskStore = useTaskStore()
const loading = ref(false)
const busy = ref(false)
const coach = ref<UnstuckResponse | null>(null)

const labels: Record<StrategicAction, string> = {
  KEEP: '立刻开始 2 分钟专注',
  MOVE_Q2: '挪到 Q2 重要不紧急',
  MOVE_Q4: '降级到 Q4 重新判断',
  POSTPONE: '顺延到明天上午',
  CANCEL: '果断取消这项任务',
}

const strategyLabel = computed(() =>
  coach.value ? labels[coach.value.strategicAction] : '立即行动',
)

let coachSeq = 0

watch(
  () => ui.stuckTask,
  async (task) => {
    const seq = ++coachSeq
    coach.value = null
    if (!task) {
      loading.value = false
      return
    }
    loading.value = true
    try {
      const result = await luminaApi.aiUnstuck(task.id)
      if (seq !== coachSeq || ui.stuckTask?.id !== task.id) return
      coach.value = result
    } catch (err) {
      if (seq !== coachSeq) return
      uni.showToast({
        title: err instanceof Error ? err.message : 'AI 拆解暂时不可用',
        icon: 'none',
      })
      ui.closeStuckCoach()
    } finally {
      if (seq === coachSeq) {
        loading.value = false
      }
    }
  },
)

function close() {
  ui.closeStuckCoach()
}

async function applyStep(step: string) {
  if (!ui.stuckTask || busy.value) return
  busy.value = true
  try {
    await luminaApi.updateTask(ui.stuckTask.id, { firstStep: step })
    uni.showToast({ title: '已写入第一步', icon: 'none' })
    emit('changed')
    close()
  } finally {
    busy.value = false
  }
}

async function applySubtasks() {
  if (!ui.stuckTask || !coach.value || busy.value) return
  busy.value = true
  try {
    const merged = [
      ...ui.stuckTask.subtasks,
      ...coach.value.suggestedSubtasks.map((title, idx) => ({
        id: `mp-coach-${Date.now()}-${idx}`,
        title,
        done: false,
        order: ui.stuckTask!.subtasks.length + idx,
      })),
    ]
    await luminaApi.updateTask(ui.stuckTask.id, { subtasks: merged })
    uni.showToast({ title: '已加入子任务', icon: 'none' })
    emit('changed')
    close()
  } finally {
    busy.value = false
  }
}

async function applyStrategy() {
  if (!ui.stuckTask || !coach.value || busy.value) return
  const task = ui.stuckTask
  const action = coach.value.strategicAction
  if (action === 'KEEP') {
    taskStore.setFocusTask(task)
    close()
    uni.navigateTo({ url: '/pages/focus/index' })
    return
  }
  busy.value = true
  try {
    if (action === 'MOVE_Q2') {
      await luminaApi.updateTask(task.id, { important: true, urgent: false })
    } else if (action === 'MOVE_Q4') {
      await luminaApi.updateTask(task.id, { important: false, urgent: false })
    } else if (action === 'POSTPONE') {
      await luminaApi.taskAction(task.id, 'postpone')
    } else if (action === 'CANCEL') {
      await luminaApi.taskAction(task.id, 'cancel')
    }
    uni.showToast({ title: '已执行建议', icon: 'none' })
    emit('changed')
    close()
  } finally {
    busy.value = false
  }
}
</script>

<style scoped lang="scss">
.coach-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.coach-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 700;
  color: var(--ai-accent);
}

.sheet-close {
  width: 34px;
  height: 34px;
  border-radius: 999px;
  background: var(--bg-subtle);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.coach-task-title {
  display: block;
  font-size: 16px;
  font-weight: 700;
  color: var(--text-primary);
  margin-bottom: 12px;
}

.coach-loading {
  padding: 28px 0;
  text-align: center;
  font-size: 13.5px;
  color: var(--text-muted);
}

.coach-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.coach-diagnosis {
  padding: 12px 14px;
  font-size: 13.5px;
  line-height: 1.6;
  color: var(--text-primary);
}

.coach-subhead {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-secondary);
}

.step-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.step-item {
  position: relative;
  padding: 11px 12px;
  border-radius: var(--radius-md);
  background: var(--bg-subtle);
  border: 1px solid var(--border-hair);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  cursor: pointer;
  transition:
    margin-top 220ms ease,
    transform 220ms ease,
    opacity 180ms ease;
}

.step-item--folded {
  margin-top: -36px;
  transform: scale(0.95);
  opacity: 0.72;
}

.step-item__text {
  flex: 1;
  font-size: 13px;
  color: var(--text-primary);
  line-height: 1.5;
}

.step-item__cta {
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 700;
  color: var(--brand);
}

.strategy-box {
  padding-top: 10px;
  border-top: 1px dashed var(--border-strong);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.strategy-box__reason {
  font-size: 12.5px;
  color: var(--text-secondary);
}

.full-btn {
  width: 100%;
  min-height: 44px;
}
</style>
