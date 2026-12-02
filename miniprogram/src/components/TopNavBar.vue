<template>
  <view class="top-nav" :style="{ paddingTop: `${topPadding}px` }">
    <view
      class="top-nav__bar"
      :style="{ paddingRight: `${rightPadding}px`, minHeight: `${barMinHeight}px` }"
    >
      <view class="top-nav__left">
        <text class="top-nav__eyebrow" v-if="subtitle">{{ subtitle }}</text>
        <text class="top-nav__title">{{ title }}</text>
      </view>
      <view class="top-nav__right">
        <slot name="right" />
        <view
          class="avatar-pill tap-scale"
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
const topPadding = ref(12)
const rightPadding = ref(16)
const barMinHeight = ref(48)

onMounted(() => {
  try {
    const info = uni.getSystemInfoSync()
    topPadding.value = Math.max(12, info.statusBarHeight || 12)
    // #ifdef MP-WEIXIN
    if (typeof uni.getMenuButtonBoundingClientRect === 'function') {
      const capsule = uni.getMenuButtonBoundingClientRect()
      if (capsule && capsule.width > 0 && info.windowWidth > 0) {
        // 为微信右上角原生胶囊按钮留出安全避让区，避免头像胶囊被遮挡
        rightPadding.value = Math.max(16, Math.ceil(info.windowWidth - capsule.left + 10))
        topPadding.value = Math.max(info.statusBarHeight || 12, Math.floor(capsule.top - 4))
        barMinHeight.value = Math.max(44, Math.ceil(capsule.height + 12))
      }
    }
    // #endif
  } catch {
    topPadding.value = 12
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
  background: var(--bg-canvas);
  backdrop-filter: blur(12px);
}

.top-nav__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px 8px;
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
  letter-spacing: 0.04em;
  color: var(--text-muted);
  text-transform: uppercase;
}

.top-nav__title {
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.02em;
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
  width: 38px;
  height: 38px;
  border-radius: 999px;
  background: var(--bg-card);
  border: 1px solid var(--border-hair);
  box-shadow: var(--shadow-card);
  display: flex;
  align-items: center;
  justify-content: center;
}

.avatar-text {
  font-size: 14px;
  font-weight: 700;
  color: var(--brand);
}

.avatar-dot {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--ai-accent);
  border: 1.5px solid var(--bg-card);
}

.avatar-dot--live {
  background: var(--success);
}
</style>
