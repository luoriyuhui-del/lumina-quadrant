<template>
  <view class="tabbar-wrap">
    <view class="tabbar">
      <view
        v-for="item in leftTabs"
        :key="item.key"
        class="tabbar__item tap-scale"
        :class="{ 'is-active': current === item.key }"
        @tap="go(item.path, item.key)"
      >
        <wd-icon
          :name="item.icon"
          size="19px"
          :color="current === item.key ? 'var(--brand)' : 'var(--text-muted)'"
        />
        <text class="tabbar__label">{{ item.label }}</text>
        <view v-if="current === item.key" class="tabbar__dot" />
      </view>

      <view class="tabbar__center">
        <view
          class="fab-plus tap-scale"
          role="button"
          aria-label="快速记事与 AI 闪念拆解"
          @tap="ui.openCapture(defaultQuadrant)"
        >
          <wd-icon name="add" size="21px" color="var(--brand-ink)" />
        </view>
      </view>

      <view
        v-for="item in rightTabs"
        :key="item.key"
        class="tabbar__item tap-scale"
        :class="{ 'is-active': current === item.key }"
        @tap="go(item.path, item.key)"
      >
        <wd-icon
          :name="item.icon"
          size="19px"
          :color="current === item.key ? 'var(--brand)' : 'var(--text-muted)'"
        />
        <text class="tabbar__label">{{ item.label }}</text>
        <view v-if="current === item.key" class="tabbar__dot" />
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import type { Quadrant } from '@/api/types'
import { useUiStore } from '@/stores/ui'

const props = withDefaults(
  defineProps<{
    current: 'today' | 'quadrant' | 'review' | 'trends'
    defaultQuadrant?: Quadrant
    beforeNavigate?: (path: string, key: string) => boolean
  }>(),
  {
    defaultQuadrant: 'Q2',
    beforeNavigate: undefined,
  },
)

const ui = useUiStore()

const leftTabs = [
  { key: 'today', label: '今日', icon: 'home', path: '/pages/today/index' },
  { key: 'quadrant', label: '象限', icon: 'app', path: '/pages/quadrant/index' },
] as const

const rightTabs = [
  { key: 'review', label: '复盘', icon: 'edit-outline', path: '/pages/review/index' },
  { key: 'trends', label: '趋势', icon: 'chart-bar', path: '/pages/trends/index' },
] as const

function go(path: string, key: string) {
  if (key === props.current) return
  if (props.beforeNavigate && !props.beforeNavigate(path, key)) return
  uni.reLaunch({ url: path })
}
</script>

<style scoped lang="scss">
.tabbar-wrap {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 400;
  padding: 0 14px calc(10px + env(safe-area-inset-bottom));
  pointer-events: none;
  display: flex;
  justify-content: center;
}

.tabbar {
  pointer-events: auto;
  width: 100%;
  max-width: 412px;
  height: var(--tabbar-height);
  border-radius: 18px;
  background: var(--bg-card-glass);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border: 1px solid var(--border-hair);
  box-shadow: var(--shadow-float);
  display: grid;
  grid-template-columns: 1fr 1fr 60px 1fr 1fr;
  align-items: center;
  padding: 0 6px;
}

.tabbar__item {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-height: 48px;
  padding-bottom: 6px;
  cursor: pointer;
}

.tabbar__label {
  font-size: 11px;
  font-weight: 500;
  color: var(--text-muted);
  line-height: 1.2;
}

.tabbar__item.is-active .tabbar__label {
  color: var(--brand);
  font-weight: 700;
}

.tabbar__dot {
  position: absolute;
  bottom: 2px;
  width: 14px;
  height: 2px;
  border-radius: 999px;
  background: var(--brand);
}

.tabbar__center {
  display: flex;
  align-items: center;
  justify-content: center;
}

.fab-plus {
  width: 40px;
  height: 40px;
  border-radius: 13px;
  background: var(--brand);
  box-shadow: var(--shadow-brand);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
</style>
