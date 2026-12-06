<template>
  <view v-if="ui.captureOpen" class="sheet-mask">
    <view class="sheet-backdrop" @tap="close" />
    <view class="sheet-panel">
      <view class="sheet-handle" />
      <view class="capture-head">
        <view class="mode-switch">
          <view
            class="mode-switch__item"
            :class="{ 'is-on': mode === 'quick' }"
            @tap="mode = 'quick'"
          >
            速记直入
          </view>
          <view
            class="mode-switch__item mode-switch__item--ai"
            :class="{ 'is-on': mode === 'ai' }"
            @tap="mode = 'ai'"
          >
            <wd-icon name="star-on" size="13px" :color="mode === 'ai' ? '#ffffff' : 'var(--ai-accent)'" />
            AI 智能拆解
          </view>
        </view>
        <view class="sheet-close" @tap="close">
          <wd-icon name="close" size="18px" color="var(--text-muted)" />
        </view>
      </view>

      <view v-if="mode === 'quick'" class="quick-form">
        <textarea
          v-model="quickTitle"
          class="sheet-textarea"
          placeholder="写下要做的事，支持先记一句再细化…"
          placeholder-style="color: #94a3b8; font-size: 14.5px;"
          :maxlength="200"
          :fixed="true"
          :cursor-spacing="24"
          :disable-default-padding="true"
        />
        <input
          v-model="quickStep"
          class="sheet-input"
          placeholder="可选：2 分钟能开始的第一步（例如：先打开文档写三行）"
          placeholder-style="color: #94a3b8; font-size: 13.5px;"
          :maxlength="200"
          :cursor-spacing="20"
          always-embed
        />
        <view class="quad-grid">
          <view
            v-for="q in QUADRANT_META"
            :key="q.id"
            class="quad-option tap-scale"
            :class="[`quad-option--${q.id}`, { 'is-selected': selectedQuadrant === q.id }]"
            @tap="selectedQuadrant = q.id"
          >
            <text class="quad-option__code">{{ q.id }}</text>
            <text class="quad-option__title">{{ q.title }}</text>
          </view>
        </view>
        <view class="sheet-footer">
          <button
            class="pill-btn pill-btn--primary full-btn tap-scale"
            :disabled="busy"
            @tap="submitQuick"
          >
            {{ busy ? '正在入格…' : `放入 ${selectedQuadrant}` }}
          </button>
        </view>
      </view>

      <view v-else class="ai-form">
        <view class="ai-tip">
          <text>输入一段口语化待办，AI 自动拆成多条任务、判断 Q1–Q4 并写出 2 分钟第一步。</text>
        </view>
        <textarea
          v-model="aiText"
          class="sheet-textarea sheet-textarea--tall"
          placeholder="例如：明晚前要把项目文档发评审；这周抽空练两次背；顺便去取快递"
          placeholder-style="color: #94a3b8; font-size: 14px;"
          :maxlength="1000"
          :fixed="true"
          :cursor-spacing="24"
          :disable-default-padding="true"
        />
        <button
          class="pill-btn pill-btn--ai full-btn tap-scale"
          :disabled="busy"
          @tap="runAiParse"
        >
          {{ busy ? '正在智能分诊…' : 'AI 拆解并分象限' }}
        </button>

        <view v-if="drafts.length > 0" class="draft-section">
          <view class="draft-section__head">
            <text class="draft-section__title">
              {{ engineMode === 'LIVE' ? 'AI 拆解建议' : '演示引擎拆解' }} · 共 {{ drafts.length }} 项
            </text>
            <text class="draft-section__sub">可勾选微调后一键入格</text>
          </view>

          <view
            v-for="item in drafts"
            :key="item.uid"
            class="draft-card"
            :class="{ 'is-off': !item.checked }"
          >
            <view class="draft-card__top">
              <view
                class="draft-check"
                :class="{ 'is-on': item.checked }"
                @tap="item.checked = !item.checked"
              >
                <wd-icon v-if="item.checked" name="check" size="12px" color="#ffffff" />
              </view>
              <input v-model="item.title" class="draft-title-input" />
              <text
                class="q-badge"
                :class="`q-badge--${item.quadrant}`"
                @tap="cycleQuadrant(item)"
              >
                {{ item.quadrant }} ↻
              </text>
            </view>
            <text class="draft-rationale">{{ item.rationale }}</text>
            <view class="draft-step-row">
              <text class="draft-step-arrow">▸</text>
              <input v-model="item.firstStep" class="draft-step-input" placeholder="2 分钟第一步" />
            </view>
            <view class="draft-meta">
              <text v-if="item.plannedDate">计划 {{ item.plannedDate }}</text>
              <text v-if="item.estimateMinutes">{{ item.estimateMinutes }} 分钟</text>
            </view>
          </view>

          <button
            class="pill-btn pill-btn--primary full-btn tap-scale"
            :disabled="savingBatch"
            @tap="confirmBatch"
          >
            {{ savingBatch ? '正在入格…' : `确认入格（${checkedCount} 项）` }}
          </button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { luminaApi } from '@/api/lumina'
import type { CreateTaskPayload, ParsedTaskDraft, Quadrant } from '@/api/types'
import { useUiStore } from '@/stores/ui'
import { QUADRANT_FLAGS, QUADRANT_META, todayInShanghai } from '@/utils/dates'

const emit = defineEmits<{
  saved: []
}>()

const ui = useUiStore()
const mode = ref<'quick' | 'ai'>('quick')
const quickTitle = ref('')
const quickStep = ref('')
const selectedQuadrant = ref<Quadrant>('Q2')
const aiText = ref('')
const busy = ref(false)
const savingBatch = ref(false)
const engineMode = ref<'LIVE' | 'DEMO_FALLBACK'>('DEMO_FALLBACK')

interface EditableDraft extends ParsedTaskDraft {
  uid: string
  checked: boolean
}
const drafts = ref<EditableDraft[]>([])

watch(
  () => ui.captureOpen,
  (open) => {
    if (open) {
      selectedQuadrant.value = ui.captureDefaultQuadrant
    }
  },
)

const checkedCount = computed(
  () => drafts.value.filter((item) => item.checked && item.title.trim()).length,
)

function close() {
  ui.closeCapture()
}

function cycleQuadrant(item: EditableDraft) {
  const order: Quadrant[] = ['Q1', 'Q2', 'Q3', 'Q4']
  const next = order[(order.indexOf(item.quadrant) + 1) % order.length]
  item.quadrant = next
}

async function submitQuick() {
  if (busy.value) return
  const title = quickTitle.value.trim()
  if (!title) {
    uni.showToast({ title: '先写点什么吧', icon: 'none' })
    return
  }
  busy.value = true
  try {
    await luminaApi.createTask({
      title,
      notes: null,
      firstStep: quickStep.value.trim() || null,
      ...QUADRANT_FLAGS[selectedQuadrant.value],
      plannedDate: todayInShanghai(),
    })
    quickTitle.value = ''
    quickStep.value = ''
    uni.showToast({ title: `已放入 ${selectedQuadrant.value}`, icon: 'none' })
    emit('saved')
    close()
  } catch (err) {
    uni.showToast({ title: err instanceof Error ? err.message : '创建失败', icon: 'none' })
  } finally {
    busy.value = false
  }
}

async function runAiParse() {
  if (busy.value) return
  const text = aiText.value.trim()
  if (!text) {
    uni.showToast({ title: '请先输入想拆解的内容', icon: 'none' })
    return
  }
  busy.value = true
  try {
    const res = await luminaApi.aiCaptureParse(text)
    engineMode.value = res.engineMode
    drafts.value = res.items.map((item, idx) => ({
      ...item,
      uid: `mp-${Date.now()}-${idx}`,
      checked: true,
    }))
  } catch (err) {
    uni.showToast({ title: err instanceof Error ? err.message : 'AI 拆解失败', icon: 'none' })
  } finally {
    busy.value = false
  }
}

async function confirmBatch() {
  if (savingBatch.value) return
  const picked = drafts.value.filter((item) => item.checked && item.title.trim())
  if (picked.length === 0) {
    uni.showToast({ title: '请至少勾选一项任务', icon: 'none' })
    return
  }
  savingBatch.value = true
  try {
    const payloads: CreateTaskPayload[] = picked.map((item) => ({
      title: item.title.trim(),
      notes: null,
      firstStep: item.firstStep.trim() || null,
      ...QUADRANT_FLAGS[item.quadrant],
      plannedDate: item.plannedDate,
      estimateMinutes: item.estimateMinutes,
      subtasks: item.subtasks.map((sub, idx) => ({
        id: `mp-sub-${Date.now()}-${idx}`,
        title: sub,
        done: false,
        order: idx,
      })),
      tags: item.tags,
    }))
    await luminaApi.batchCreateTasks(payloads)
    aiText.value = ''
    drafts.value = []
    uni.showToast({ title: `已入格 ${payloads.length} 项任务`, icon: 'none' })
    emit('saved')
    close()
  } catch (err) {
    uni.showToast({ title: err instanceof Error ? err.message : '批量入格失败', icon: 'none' })
  } finally {
    savingBatch.value = false
  }
}
</script>

<style scoped lang="scss">
.capture-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}

.mode-switch {
  display: inline-flex;
  padding: 3px;
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  gap: 4px;
}

.mode-switch__item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 14px;
  border-radius: var(--radius-pill);
  font-size: 13px;
  font-weight: 600;
  color: var(--text-secondary);
  cursor: pointer;
}

.mode-switch__item.is-on {
  background: var(--brand);
  color: #ffffff;
}

.mode-switch__item--ai.is-on {
  background: var(--ai-accent);
  color: #ffffff;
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

.quick-form,
.ai-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.sheet-textarea {
  width: 100%;
  height: 88px;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--input-bg);
  border: 1.5px solid var(--border-input);
  color: var(--text-primary);
  font-size: 15px;
  line-height: 1.5;
}

.sheet-textarea--tall {
  height: 108px;
}

.sheet-input {
  width: 100%;
  height: 46px;
  padding: 0 14px;
  border-radius: 12px;
  background: var(--input-bg);
  border: 1.5px solid var(--border-input);
  color: var(--text-primary);
  font-size: 13.5px;
}

.quad-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.quad-option {
  padding: 10px 12px;
  border-radius: var(--radius-md);
  border: 1.5px solid var(--border-hair);
  background: var(--bg-subtle);
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}

.quad-option__code {
  font-size: 12px;
  font-weight: 700;
}

.quad-option__title {
  font-size: 13px;
  color: var(--text-primary);
  font-weight: 500;
}

.quad-option--Q1.is-selected {
  background: var(--q1-bg);
  border-color: var(--q1);
  .quad-option__code { color: var(--q1); }
}
.quad-option--Q2.is-selected {
  background: var(--q2-bg);
  border-color: var(--q2);
  .quad-option__code { color: var(--q2); }
}
.quad-option--Q3.is-selected {
  background: var(--q3-bg);
  border-color: var(--q3);
  .quad-option__code { color: var(--q3); }
}
.quad-option--Q4.is-selected {
  background: var(--q4-bg);
  border-color: var(--q4);
  .quad-option__code { color: var(--q4); }
}

.ai-tip {
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--ai-surface);
  border: 1px solid var(--ai-border);
  font-size: 12.5px;
  color: var(--text-secondary);
}

.draft-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 4px;
}

.draft-section__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.draft-section__title {
  font-size: 13px;
  font-weight: 700;
  color: var(--ai-accent);
}

.draft-section__sub {
  font-size: 11.5px;
  color: var(--text-muted);
}

.draft-card {
  padding: 12px;
  border-radius: var(--radius-md);
  background: var(--bg-subtle);
  border: 1px solid var(--border-hair);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.draft-card.is-off {
  opacity: 0.45;
}

.draft-card__top {
  display: flex;
  align-items: center;
  gap: 8px;
}

.draft-check {
  width: 20px;
  height: 20px;
  border-radius: 6px;
  border: 1.5px solid var(--border-strong);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
}

.draft-check.is-on {
  background: var(--brand);
  border-color: var(--brand);
}

.draft-title-input {
  flex: 1;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
}

.draft-rationale {
  font-size: 12px;
  color: var(--text-secondary);
}

.draft-step-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  border-radius: 8px;
  background: var(--bg-card);
}

.draft-step-arrow {
  color: var(--brand);
  font-size: 11px;
}

.draft-step-input {
  flex: 1;
  font-size: 12.5px;
  color: var(--text-secondary);
}

.draft-meta {
  display: flex;
  gap: 10px;
  font-size: 11.5px;
  color: var(--text-muted);
}

.q-badge {
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  flex-shrink: 0;
  cursor: pointer;
}
.q-badge--Q1 { background: var(--q1-bg); color: var(--q1); }
.q-badge--Q2 { background: var(--q2-bg); color: var(--q2); }
.q-badge--Q3 { background: var(--q3-bg); color: var(--q3); }
.q-badge--Q4 { background: var(--q4-bg); color: var(--q4); }

.full-btn {
  width: 100%;
  min-height: 44px;
}
</style>
