<template>
  <view class="top-nav" :style="{ paddingTop: `${topPadding}px` }">
    <view
      class="top-nav__bar"
      :style="{ paddingRight: `${rightPadding}px`, minHeight: `${barMinHeight}px` }"
    >
      <view class="top-nav__left">
        <text class="top-nav__eyebrow" v-if="subtitle">{{ subtitle }}</text>
        <text class="top-nav__title editorial-title">{{ title }}</text>
      </view>
      <view class="top-nav__right">
        <slot name="right" />
        <view
          class="avatar-pill tap-scale"
          :class="{ 'is-demo': auth.user?.demo }"
          role="button"
          aria-label="打开个人中心与 AI 状态"
          @tap="openProfile"
        >
          <view class="avatar-dot" :class="{ 'avatar-dot--live': isLive }" />
          <text class="avatar-text">{{ initial }}</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

defineProps<{
  title: string
  subtitle?: string
}>()

const auth = useAuthStore()
const ui = useUiStore()
const topPadding = ref(10)
const rightPadding = ref(16)
const barMinHeight = ref(46)

onMounted(() => {
  try {
    const info = uni.getSystemInfoSync()
    topPadding.value = Math.max(10, info.statusBarHeight || 10)
    // #ifdef MP-WEIXIN
    if (typeof uni.getMenuButtonBoundingClientRect === 'function') {
      const capsule = uni.getMenuButtonBoundingClientRect()
      if (capsule && capsule.width > 0 && info.windowWidth > 0) {
        rightPadding.value = Math.max(16, Math.ceil(info.windowWidth - capsule.left + 10))
        topPadding.value = Math.max(info.statusBarHeight || 10, Math.floor(capsule.top - 4))
        barMinHeight.value = Math.max(44, Math.ceil(capsule.height + 10))
      }
    }
    // #endif
  } catch {
    topPadding.value = 10
    rightPadding.value = 16
  }
  if (auth.user) {
    ui.refreshAiStatus()
  }
})

const initial = computed(() => {
  const name = auth.user?.displayName || auth.user?.username || '我'
  return name.slice(0, 1).toUpperCase()
})

const isLive = computed(() => ui.aiStatus?.engineMode === 'LIVE')

function openProfile() {
  ui.refreshAiStatus()
  ui.profileOpen = true
}
</script>

<style scoped lang="scss">
.top-nav {
  position: sticky;
  top: 0;
  z-index: 200;
  background: var(--bg-canvas-glass);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border-bottom: 1px solid var(--border-hair);
}

.top-nav__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 16px 10px;
  gap: 12px;
}

.top-nav__left {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.top-nav__eyebrow {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: var(--text-muted);
  line-height: 1.3;
}

.top-nav__title {
  font-size: 21px;
  color: var(--text-primary);
  line-height: 1.25;
}

.top-nav__right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.avatar-pill {
  position: relative;
  width: 36px;
  height: 36px;
  border-radius: 999px;
  background: var(--bg-card);
  border: 1px solid var(--border-strong);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.avatar-pill.is-demo {
  border-color: var(--ai-accent);
  background: var(--ai-surface);
}

.avatar-text {
  font-family: var(--font-display);
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
}

.avatar-pill.is-demo .avatar-text {
  color: var(--ai-accent);
}

.avatar-dot {
  position: absolute;
  top: 0;
  right: 0;
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--ai-accent);
  border: 1.5px solid var(--bg-canvas);
}

.avatar-dot--live {
  background: var(--success);
}
</style>
