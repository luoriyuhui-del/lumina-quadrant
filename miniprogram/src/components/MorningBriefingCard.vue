<template>
  <view v-if="!hasBriefing" class="briefing-strip bento-card">
    <view class="briefing-strip__left">
      <wd-icon name="star-on" size="14px" color="var(--ai-accent)" />
      <text class="briefing-strip__title">AI 晨间减法简报</text>
    </view>
    <button
      class="briefing-strip__btn tap-scale"
      :disabled="busy"
      @tap="generate(false)"
    >
      {{ busy ? '生成中…' : '生成简报' }}
    </button>
  </view>

  <view v-else class="briefing-card bento-card" :class="tierClass">
    <view class="briefing-head">
      <view class="briefing-head__left">
        <text class="briefing-badge">{{ tierLabel }}</text>
        <text v-if="briefing?.yesterdaySummary" class="briefing-sub">
          {{ briefing.yesterdaySummary }}
        </text>
      </view>
      <view class="briefing-head__right">
        <text class="briefing-link" @tap="generate(true)">
          {{ busy ? '…' : '刷新' }}
        </text>
        <text class="briefing-link" @tap="collapsed = !collapsed">
          {{ collapsed ? '展开' : '收起' }}
        </text>
      </view>
    </view>

    <text class="briefing-headline">{{ briefing?.headline }}</text>

    <view v-if="!collapsed && (focusItems.length > 0 || deferItems.length > 0)" class="briefing-body">
      <view v-if="focusItems.length > 0" class="briefing-section">
        <text class="briefing-section__label">今日聚焦</text>
        <view
          v-for="item in focusItems"
          :key="item.taskId"
          class="briefing-row"
        >
          <text class="q-chip" :class="`q-chip--${item.quadrant}`">
            {{ item.quadrant }}
          </text>
          <view class="briefing-row__text">
            <text class="briefing-row__title">{{ item.title }}</text>
            <text class="briefing-row__reason">{{ item.reason }}</text>
          </view>
          <text
            v-if="findOpenTask(item.taskId)"
            class="briefing-go tap-scale"
            @tap="startFocus(item.taskId)"
          >
            专注
          </text>
        </view>
      </view>

      <view v-if="deferItems.length > 0" class="briefing-section briefing-section--defer">
        <text class="briefing-section__label">建议减负</text>
        <view
          v-for="item in deferItems"
          :key="item.taskId"
          class="briefing-row"
        >
          <text class="q-chip" :class="`q-chip--${item.quadrant}`">
            {{ item.quadrant }}
          </text>
          <view class="briefing-row__text">
            <text class="briefing-row__title">{{ item.title }}</text>
            <text class="briefing-row__reason">{{ item.reason }}</text>
          </view>
          <text
            class="briefing-defer tap-scale"
            :class="{ 'is-done': deferredIds.includes(item.taskId) }"
            @tap="executeDefer(item)"
          >
            {{
              deferredIds.includes(item.taskId)
                ? '已减负'
                : item.action === 'MOVE_Q4'
                  ? '移入 Q4'
                  : '顺延明天'
            }}
          </text>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { luminaApi } from '@/api/lumina'
import type { MorningBriefing, MorningDeferItem, Task } from '@/api/types'

const props = defineProps<{
  date: string
  briefing: MorningBriefing | null
  tasks: Task[]
}>()

const emit = defineEmits<{
  updated: [next: MorningBriefing]
  focus: [task: Task]
  changed: []
}>()

const busy = ref(false)
const collapsed = ref(false)
const deferredIds = ref<number[]>([])
const deferBusyId = ref<number | null>(null)

const hasBriefing = computed(() => Boolean(props.briefing?.exists))
const focusItems = computed(() => props.briefing?.focusItems ?? [])
const deferItems = computed(() => props.briefing?.deferItems ?? [])

const tierLabel = computed(() => {
  switch (props.briefing?.tier) {
    case 'REST_DAY':
      return '休整模式'
    case 'QUIET_YESTERDAY':
      return '轻盈重启'
    default:
      return '晨间减法'
  }
})

const tierClass = computed(() =>
  props.briefing?.tier === 'REST_DAY' ? 'is-rest' : '',
)

function findOpenTask(taskId: number): Task | undefined {
  return props.tasks.find(
    (t) => t.id === taskId && (t.status === 'TODO' || t.status === 'IN_PROGRESS'),
  )
}

function startFocus(taskId: number) {
  const matched = findOpenTask(taskId)
  if (matched) emit('focus', matched)
}

async function generate(forceRefresh: boolean) {
  if (busy.value) return
  busy.value = true
  try {
    const next = await luminaApi.generateMorningBriefing(props.date, forceRefresh)
    collapsed.value = false
    deferredIds.value = []
    emit('updated', next)
  } catch (err) {
    uni.showToast({
      title: err instanceof Error ? err.message : '生成简报失败',
      icon: 'none',
    })
  } finally {
    busy.value = false
  }
}

async function executeDefer(item: MorningDeferItem) {
  if (deferBusyId.value !== null || deferredIds.value.includes(item.taskId)) return
  deferBusyId.value = item.taskId
  try {
    if (item.action === 'MOVE_Q4') {
      await luminaApi.updateTask(item.taskId, { important: false, urgent: false })
      uni.showToast({ title: '已移入 Q4', icon: 'none' })
    } else {
      await luminaApi.taskAction(item.taskId, 'postpone')
      uni.showToast({ title: '已顺延明天', icon: 'none' })
    }
    deferredIds.value = [...deferredIds.value, item.taskId]
    emit('changed')
  } catch {
    uni.showToast({ title: '操作失败，请重试', icon: 'none' })
  } finally {
    deferBusyId.value = null
  }
}
</script>

<style scoped lang="scss">
.briefing-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 11px 14px;
  margin-bottom: 12px;
}

.briefing-strip__left {
  display: flex;
  align-items: center;
  gap: 7px;
}

.briefing-strip__title {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--text-primary);
}

.briefing-strip__btn {
  margin: 0;
  padding: 5px 12px;
  border-radius: var(--radius-pill);
  background: var(--ai-surface);
  border: 1px solid var(--ai-border);
  color: var(--ai-accent);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.4;
}

.briefing-card {
  padding: 14px;
  margin-bottom: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  border-left: 3px solid var(--ai-accent);
}

.briefing-card.is-rest {
  border-left-color: #2f9e66;
}

.briefing-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.briefing-head__left {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}

.briefing-badge {
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--ai-surface);
  color: var(--ai-accent);
  font-size: 11px;
  font-weight: 700;
}

.briefing-card.is-rest .briefing-badge {
  background: rgba(47, 158, 102, 0.14);
  color: #2f9e66;
}

.briefing-sub {
  font-size: 11.5px;
  color: var(--text-muted);
}

.briefing-head__right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.briefing-link {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
}

.briefing-headline {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  line-height: 1.45;
}

.briefing-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.briefing-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.briefing-section--defer {
  padding-top: 8px;
  border-top: 1px dashed var(--border-hair);
}

.briefing-section__label {
  font-size: 11px;
  font-weight: 700;
  color: var(--text-muted);
}

.briefing-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--bg-subtle);
}

.q-chip {
  padding: 2px 6px;
  border-radius: 5px;
  font-size: 10.5px;
  font-weight: 800;
  flex-shrink: 0;
}
.q-chip--Q1 { background: var(--q1-bg); color: var(--q1); }
.q-chip--Q2 { background: var(--q2-bg); color: var(--q2); }
.q-chip--Q3 { background: var(--q3-bg); color: var(--q3); }
.q-chip--Q4 { background: var(--q4-bg); color: var(--q4); }

.briefing-row__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.briefing-row__title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
}

.briefing-row__reason {
  font-size: 11.5px;
  color: var(--text-muted);
}

.briefing-go,
.briefing-defer {
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  font-size: 11.5px;
  font-weight: 600;
  flex-shrink: 0;
  background: var(--bg-card);
  border: 1px solid var(--border-hair);
  color: var(--brand);
}

.briefing-defer {
  color: var(--text-secondary);
}

.briefing-defer.is-done {
  color: #2f9e66;
  border-color: rgba(47, 158, 102, 0.35);
}
</style>
