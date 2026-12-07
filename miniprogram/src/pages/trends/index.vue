<template>
  <view class="page-shell" :class="{ 'theme-dark': ui.dark, 'theme-calm': ui.calmMode }">
    <TopNavBar title="效能洞察" subtitle="Trends Bento">
      <template #right>
        <view class="window-seg">
          <view
            v-for="w in windows"
            :key="w"
            class="window-seg__item"
            :class="{ 'is-on': days === w }"
            @tap="changeWindow(w)"
          >
            {{ w }}天
          </view>
        </view>
      </template>
    </TopNavBar>

    <view class="page-body">
      <!-- 2×2 核心指标 Bento -->
      <view class="kpi-grid">
        <view class="bento-card kpi-card">
          <text class="kpi-card__label">累计完成</text>
          <text class="kpi-card__num num">{{ totalCompleted }}</text>
          <text class="kpi-card__sub">近 {{ days }} 天任务</text>
        </view>
        <view class="bento-card kpi-card">
          <text class="kpi-card__label">累计专注</text>
          <text class="kpi-card__num num">{{ totalFocus }}</text>
          <text class="kpi-card__sub">分钟深度投入</text>
        </view>
        <view class="bento-card kpi-card">
          <text class="kpi-card__label">重要任务占比</text>
          <text class="kpi-card__num num">{{ importantRatioText }}</text>
          <text class="kpi-card__sub">Q1 + Q2 占比</text>
        </view>
        <view class="bento-card kpi-card">
          <text class="kpi-card__label">复盘记录</text>
          <text class="kpi-card__num num">{{ reviewedCount }}</text>
          <text class="kpi-card__sub">天完成每日反思</text>
        </view>
      </view>

      <!-- 个人黄金心流窗口 Bento 卡 -->
      <view v-if="flowProfile" class="bento-card panel-card flow-card">
        <view class="panel-card__head">
          <text class="panel-card__title">个人黄金心流窗口</text>
          <text v-if="flowProfile.unlocked && flowProfile.bestWindowLabel" class="flow-best-chip">
            {{ flowProfile.bestWindowLabel }}
          </text>
          <text v-else class="panel-card__sub num">
            {{ flowProfile.sampleCount }} / {{ flowProfile.requiredSamples }} 条
          </text>
        </view>
        <text class="flow-insight">{{ flowProfile.insight }}</text>
        <view v-if="!flowProfile.unlocked" class="flow-lock-track">
          <view class="flow-lock-fill" :style="{ width: `${flowUnlockPct}%` }" />
        </view>
        <view v-else class="flow-slots">
          <view
            v-for="slot in flowProfile.slots"
            :key="slot.key"
            class="flow-slot"
            :class="{ 'is-best': slot.key === flowProfile.bestWindowKey }"
          >
            <view class="flow-slot__row">
              <text class="flow-slot__name">
                {{ slot.label }}
                <text v-if="slot.key === flowProfile.bestWindowKey" class="flow-slot__badge">
                  黄金档
                </text>
              </text>
              <text class="flow-slot__range num">{{ slot.rangeLabel }}</text>
            </view>
            <view class="flow-slot__track">
              <view class="flow-slot__fill" :style="{ width: `${flowSlotPct(slot.score)}%` }" />
            </view>
            <text class="flow-slot__meta num">
              完成 {{ slot.completedCount }} 项 · 专注 {{ slot.focusMinutes }} 分钟
            </text>
          </view>
        </view>
      </view>

      <!-- 四象限完成分布 Bento 卡 -->
      <view class="bento-card panel-card">
        <view class="panel-card__head">
          <text class="panel-card__title">四象限完成分布</text>
          <text class="panel-card__sub">近 {{ days }} 天</text>
        </view>
        <view class="quad-bars">
          <view v-for="q in QUADRANT_META" :key="q.id" class="qbar-row">
            <text class="qbar-label">{{ q.id }} {{ q.title }}</text>
            <view class="qbar-track">
              <view
                class="qbar-fill"
                :class="`qbar-fill--${q.id}`"
                :style="{ width: `${quadPercent(q.id)}%` }"
              />
            </view>
            <text class="qbar-val num">{{ breakdown[q.id] ?? 0 }}</text>
          </view>
        </view>
      </view>

      <!-- 每日完成柱状趋势图（纯跨端布局，微信小程序 & H5 100% 兼容） -->
      <view class="bento-card panel-card">
        <view class="panel-card__head">
          <text class="panel-card__title">每日完成节奏</text>
          <text class="panel-card__sub num">最高 {{ maxDaily }} 项/日</text>
        </view>
        <view class="bar-chart">
          <view v-for="item in chartItems" :key="item.date" class="bar-col">
            <view class="bar-col__pillar-wrap">
              <view
                class="bar-col__pillar"
                :class="{ 'is-empty': item.completedCount === 0 }"
                :style="{ height: `${barHeight(item.completedCount)}%` }"
              />
            </view>
            <text class="bar-col__label num">{{ item.date.slice(8) }}</text>
          </view>
        </view>
      </view>

      <!-- 近 16 周紧凑热力图 -->
      <view class="bento-card panel-card">
        <view class="panel-card__head">
          <text class="panel-card__title">近期活跃热力图</text>
          <text class="panel-card__sub">最近 16 周 · 有动静 {{ activeHeatDays }} 天</text>
        </view>
        <view class="heat-grid">
          <view
            v-for="cell in heatCells"
            :key="cell.date"
            class="heat-cell"
            :class="cell.restDay ? 'heat-cell--rest' : `heat-cell--l${cell.level}`"
          />
        </view>
        <view class="heat-legend">
          <view class="heat-dot heat-cell--rest" />
          <text class="heat-rest-label">休整日</text>
          <text>少</text>
          <view v-for="lv in [0, 1, 2, 3, 4]" :key="lv" class="heat-dot" :class="`heat-cell--l${lv}`" />
          <text>多</text>
        </view>
      </view>
    </view>

    <CustomTabBar current="trends" />
    <AppOverlays @changed="load" />
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { luminaApi } from '@/api/lumina'
import type { Quadrant, Trends } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { QUADRANT_META } from '@/utils/dates'
import TopNavBar from '@/components/TopNavBar.vue'
import CustomTabBar from '@/components/CustomTabBar.vue'
import AppOverlays from '@/components/AppOverlays.vue'

const auth = useAuthStore()
const ui = useUiStore()
const windows = [7, 30, 90] as const
const days = ref<7 | 30 | 90>(7)
const trendData = ref<Trends | null>(null)
const heatData = ref<Trends | null>(null)

let loadSeq = 0

async function load(refreshHeat = true) {
  const ok = await auth.ensureAuthenticated()
  if (!ok) return
  const seq = ++loadSeq
  try {
    if (refreshHeat || !heatData.value) {
      const [tr, ht] = await Promise.all([
        luminaApi.trends(days.value),
        luminaApi.trends(180),
      ])
      if (seq !== loadSeq) return
      trendData.value = tr
      heatData.value = ht
    } else {
      const tr = await luminaApi.trends(days.value)
      if (seq !== loadSeq) return
      trendData.value = tr
    }
  } catch (err) {
    if (seq !== loadSeq) return
    uni.showToast({
      title: err instanceof Error ? err.message : '趋势数据加载失败',
      icon: 'none',
    })
  }
}

onShow(() => {
  void load(true)
})

function changeWindow(w: 7 | 30 | 90) {
  if (days.value === w) return
  days.value = w
  void load(false)
}

const items = computed(() => trendData.value?.items ?? [])
const totalCompleted = computed(() =>
  items.value.reduce((sum, item) => sum + item.completedCount, 0),
)
const totalFocus = computed(
  () =>
    trendData.value?.totalFocusMinutes ??
    items.value.reduce((sum, item) => sum + (item.focusMinutes ?? 0), 0),
)
const reviewedCount = computed(
  () => items.value.filter((item) => item.reviewed).length,
)
const breakdown = computed<Record<Quadrant, number>>(
  () => trendData.value?.quadrantBreakdown ?? { Q1: 0, Q2: 0, Q3: 0, Q4: 0 },
)
const importantRatioText = computed(() => {
  const total =
    (breakdown.value.Q1 ?? 0) +
    (breakdown.value.Q2 ?? 0) +
    (breakdown.value.Q3 ?? 0) +
    (breakdown.value.Q4 ?? 0)
  if (total === 0) return '暂无'
  const imp = (breakdown.value.Q1 ?? 0) + (breakdown.value.Q2 ?? 0)
  return `${Math.round((imp / total) * 100)}%`
})

const maxQuad = computed(() =>
  Math.max(1, ...Object.values(breakdown.value)),
)

function quadPercent(q: Quadrant): number {
  const count = breakdown.value[q] ?? 0
  return count === 0 ? 0 : Math.round((count / maxQuad.value) * 100)
}

const chartItems = computed(() => {
  const list = items.value
  return list.length > 14 ? list.slice(list.length - 14) : list
})

const maxDaily = computed(() =>
  Math.max(1, ...chartItems.value.map((i) => i.completedCount)),
)

function barHeight(count: number): number {
  if (count <= 0) return 6
  return Math.max(14, Math.round((count / maxDaily.value) * 100))
}

const flowProfile = computed(() => trendData.value?.flowProfile ?? null)
const flowUnlockPct = computed(() => {
  if (!flowProfile.value) return 0
  return Math.min(
    100,
    Math.round(
      (flowProfile.value.sampleCount / Math.max(1, flowProfile.value.requiredSamples)) * 100,
    ),
  )
})
const maxFlowScore = computed(() =>
  Math.max(1, ...(flowProfile.value?.slots.map((s) => s.score) ?? [1])),
)
function flowSlotPct(score: number): number {
  if (score <= 0) return 0
  return Math.max(8, Math.round((score / maxFlowScore.value) * 100))
}

const heatCells = computed(() => {
  const src = heatData.value?.items ?? []
  const recent = src.slice(Math.max(0, src.length - 112))
  return recent.map((day) => ({
    date: day.date,
    count: day.completedCount,
    restDay: Boolean(day.restDay),
    level: Math.min(4, day.completedCount),
  }))
})

const activeHeatDays = computed(
  () => heatCells.value.filter((c) => c.count > 0).length,
)
</script>

<style scoped lang="scss">
.window-seg {
  display: inline-flex;
  padding: 3px;
  border-radius: var(--radius-pill);
  background: var(--bg-card);
  border: 1px solid var(--border-hair);
}

.window-seg__item {
  padding: 5px 9px;
  border-radius: var(--radius-pill);
  font-size: 11.5px;
  font-weight: 700;
  color: var(--text-muted);
  cursor: pointer;
}

.window-seg__item.is-on {
  background: var(--brand);
  color: #ffffff;
}

.kpi-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 12px;
}

.kpi-card {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

/* #ifdef H5 */
.kpi-card {
  position: relative;
  overflow: hidden;
  transition:
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 220ms ease,
    border-color 200ms ease;
}

.kpi-card:hover {
  transform: translateY(-3px) scale(1.012);
  border-color: var(--ai-border);
  box-shadow: 0 12px 26px rgba(59, 111, 245, 0.12);
}

.theme-calm .kpi-card:hover {
  transform: none;
  box-shadow: var(--shadow-card);
}
/* #endif */

.kpi-card__label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-muted);
}

.kpi-card__num {
  font-size: 26px;
  font-weight: 800;
  color: var(--text-primary);
  line-height: 1.15;
}

.kpi-card__sub {
  font-size: 11.5px;
  color: var(--text-secondary);
}

.panel-card {
  padding: 16px;
  margin-bottom: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.panel-card__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.panel-card__title {
  font-size: 15px;
  font-weight: 700;
  color: var(--text-primary);
}

.panel-card__sub {
  font-size: 11.5px;
  color: var(--text-muted);
}

.quad-bars {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.qbar-row {
  display: grid;
  grid-template-columns: 106px 1fr 28px;
  align-items: center;
  gap: 10px;
}

.qbar-label {
  font-size: 12.5px;
  color: var(--text-secondary);
  font-weight: 500;
}

.qbar-track {
  height: 9px;
  border-radius: 999px;
  background: var(--bg-subtle);
  overflow: hidden;
}

.qbar-fill {
  height: 100%;
  border-radius: 999px;
}

.qbar-fill--Q1 { background: var(--q1); }
.qbar-fill--Q2 { background: var(--q2); }
.qbar-fill--Q3 { background: var(--q3); }
.qbar-fill--Q4 { background: var(--q4); }

.qbar-val {
  text-align: right;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-primary);
}

.bar-chart {
  height: 120px;
  display: flex;
  align-items: flex-end;
  gap: 6px;
  padding-top: 8px;
}

.bar-col {
  flex: 1;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
}

.bar-col__pillar-wrap {
  flex: 1;
  width: 100%;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

.bar-col__pillar {
  width: 100%;
  max-width: 18px;
  border-radius: 6px 6px 3px 3px;
  background: linear-gradient(180deg, var(--brand) 0%, var(--ai-accent) 100%);
}

.bar-col__pillar.is-empty {
  background: var(--bg-subtle);
}

.bar-col__label {
  font-size: 10px;
  color: var(--text-muted);
}

.heat-grid {
  display: grid;
  grid-template-columns: repeat(16, 1fr);
  gap: 4px;
}

.heat-cell {
  aspect-ratio: 1;
  border-radius: 4px;
}

.heat-cell--l0 { background: var(--bg-subtle); }
.heat-cell--l1 { background: rgba(59, 111, 245, 0.28); }
.heat-cell--l2 { background: rgba(59, 111, 245, 0.52); }
.heat-cell--l3 { background: rgba(59, 111, 245, 0.76); }
.heat-cell--l4 { background: var(--brand); }
.heat-cell--rest {
  background: rgba(16, 185, 129, 0.42);
  box-shadow: inset 0 0 0 1px rgba(16, 185, 129, 0.72);
}

.heat-rest-label {
  margin-right: 8px;
}

.flow-best-chip {
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--ai-surface);
  color: var(--ai-accent);
  font-size: 11px;
  font-weight: 700;
}

.flow-insight {
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--text-secondary);
}

.flow-lock-track {
  height: 6px;
  border-radius: 999px;
  background: var(--bg-subtle);
  overflow: hidden;
}

.flow-lock-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--ai-accent);
}

.flow-slots {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.flow-slot {
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--bg-subtle);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.flow-slot.is-best {
  background: var(--brand-soft);
}

.flow-slot__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.flow-slot__name {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-primary);
}

.flow-slot__badge {
  margin-left: 5px;
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  background: var(--brand);
  color: #ffffff;
  font-size: 10px;
}

.flow-slot__range,
.flow-slot__meta {
  font-size: 11.5px;
  color: var(--text-muted);
}

.flow-slot__track {
  height: 5px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.22);
  overflow: hidden;
}

.flow-slot__fill {
  height: 100%;
  border-radius: 999px;
  background: var(--brand);
}

.heat-legend {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 5px;
  font-size: 11px;
  color: var(--text-muted);
}

.heat-dot {
  width: 10px;
  height: 10px;
  border-radius: 3px;
}
</style>
