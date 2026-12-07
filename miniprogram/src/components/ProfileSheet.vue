<template>
  <view v-if="ui.profileOpen" class="sheet-mask">
    <view class="sheet-backdrop" @tap="ui.profileOpen = false" />
    <view class="sheet-panel">
      <view class="sheet-handle" />
      <view class="profile-head">
        <view class="profile-user">
          <view class="profile-avatar">{{ initial }}</view>
          <view class="profile-meta">
            <text class="profile-name">{{ auth.user?.displayName || auth.user?.username }}</text>
            <text class="profile-sub">
              {{ auth.user?.demo ? '隔离演示空间 · 24h 自动回收' : `@${auth.user?.username}` }}
            </text>
          </view>
        </view>
        <view class="sheet-close" @tap="ui.profileOpen = false">
          <wd-icon name="close" size="18px" color="var(--text-muted)" />
        </view>
      </view>

      <view v-if="ui.aiStatus" class="ai-card ai-box">
        <view class="ai-box__row">
          <text class="ai-box__label">AI 引擎模式</text>
          <text class="ai-box__val">
            {{ ui.aiStatus.engineMode === 'LIVE' ? '真实大模型' : '启发式演示引擎' }}
          </text>
        </view>
        <view class="ai-box__row">
          <text class="ai-box__label">当前模型</text>
          <text class="ai-box__val">{{ ui.aiStatus.model }}</text>
        </view>
        <view class="ai-box__row">
          <text class="ai-box__label">本小时剩余配额</text>
          <text class="ai-box__val num">
            {{ ui.aiStatus.remainingQuota }} / {{ ui.aiStatus.hourlyLimit }}
          </text>
        </view>
      </view>

      <view class="profile-actions">
        <view class="action-row tap-scale" @tap="ui.toggleDark">
          <text>外观主题</text>
          <text class="action-row__right">{{ ui.dark ? '墨色深炭' : '纸本浅色' }}</text>
        </view>

        <view class="action-row tap-scale" @tap="ui.toggleCalmMode">
          <text>静谧模式</text>
          <text class="action-row__right">
            {{ ui.calmMode ? '已开启 · 减弱动效' : '已关闭 · 完整微交互' }}
          </text>
        </view>

        <view class="profile-hold-row">
          <HoldConfirmBtn
            v-if="auth.user?.demo"
            label="按住重置演示"
            holding-label="继续按住…"
            loading-label="正在重置…"
            variant="soft"
            :duration-ms="1200"
            :loading="resetting"
            @confirm="handleResetDemo"
          />

          <HoldConfirmBtn
            label="按住退出登录"
            holding-label="继续按住…"
            variant="danger"
            :duration-ms="1200"
            @confirm="handleLogout"
          />
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import HoldConfirmBtn from '@/components/HoldConfirmBtn.vue'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const emit = defineEmits<{
  changed: []
}>()

const auth = useAuthStore()
const ui = useUiStore()
const resetting = ref(false)

const initial = computed(() => {
  const name = auth.user?.displayName || auth.user?.username || '我'
  return name.slice(0, 1).toUpperCase()
})

async function handleResetDemo() {
  if (resetting.value) return
  resetting.value = true
  try {
    await auth.resetDemo()
    uni.showToast({ title: '已恢复初始演示数据', icon: 'none' })
    ui.profileOpen = false
    emit('changed')
  } finally {
    resetting.value = false
  }
}

async function handleLogout() {
  ui.profileOpen = false
  await auth.logout()
}
</script>

<style scoped lang="scss">
.profile-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}

.profile-user {
  display: flex;
  align-items: center;
  gap: 12px;
}

.profile-avatar {
  width: 44px;
  height: 44px;
  border-radius: 13px;
  background: var(--brand-soft);
  border: 1px solid var(--brand-border);
  color: var(--brand);
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}

.profile-meta {
  display: flex;
  flex-direction: column;
}

.profile-name {
  font-size: 16px;
  font-weight: 700;
  color: var(--text-primary);
}

.profile-sub {
  font-size: 12px;
  color: var(--text-muted);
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

.ai-box {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 14px;
}

.ai-box__row {
  display: flex;
  justify-content: space-between;
  font-size: 13px;
}

.ai-box__label {
  color: var(--text-secondary);
}

.ai-box__val {
  font-weight: 600;
  color: var(--text-primary);
}

.profile-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.profile-hold-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding-top: 8px;
}

.action-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 13px 14px;
  border-radius: var(--radius-md);
  background: var(--bg-subtle);
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  cursor: pointer;
}

.action-row__right {
  font-size: 13px;
  font-weight: 500;
  color: var(--brand);
}

.action-row--danger {
  justify-content: center;
  color: var(--danger);
  background: var(--danger-soft);
}
</style>
