<template>
  <view class="login-shell" :class="{ 'theme-dark': ui.dark }">
    <view class="login-hero">
      <view class="brand-badge">
        <view class="brand-badge__dot brand-badge__dot--1" />
        <view class="brand-badge__dot brand-badge__dot--2" />
        <view class="brand-badge__dot brand-badge__dot--3" />
        <view class="brand-badge__dot brand-badge__dot--4" />
      </view>
      <text class="login-brand">Lumina Quadrant</text>
      <text class="login-title editorial-title">把重要的事，留在今天。</text>
      <text class="login-sub">四象限纸本排程 · AI 拆解第一步 · 流式日周复盘</text>
    </view>

    <view class="bento-card login-card">
      <view class="seg-tabs">
        <view
          class="seg-tabs__item"
          :class="{ 'is-on': mode === 'login' }"
          @tap="switchMode('login')"
        >
          登录
        </view>
        <view
          class="seg-tabs__item"
          :class="{ 'is-on': mode === 'register' }"
          @tap="switchMode('register')"
        >
          注册新账号
        </view>
      </view>

      <view v-if="errorMsg" class="error-banner">
        <wd-icon name="tips" size="15px" color="var(--danger)" />
        <text class="error-banner__text">{{ errorMsg }}</text>
      </view>

      <view class="form-field">
        <text class="form-label">用户名</text>
        <view class="input-box" :class="{ 'is-focused': focusedField === 'username' }">
          <wd-icon name="user" size="16px" :color="focusedField === 'username' ? 'var(--brand)' : 'var(--text-muted)'" />
          <input
            v-model="username"
            class="input-box__inner"
            placeholder="请输入用户名（注册需 3-32 位字母数字）"
            placeholder-style="color: #8c8677; font-size: 14px;"
            confirm-type="next"
            @focus="focusedField = 'username'"
            @blur="focusedField = ''"
          />
          <view v-if="username" class="input-box__action" @tap="username = ''">
            <wd-icon name="close-circle-filled" size="16px" color="var(--text-muted)" />
          </view>
        </view>
      </view>

      <view v-if="mode === 'register'" class="form-field">
        <text class="form-label">显示昵称（可选）</text>
        <view class="input-box" :class="{ 'is-focused': focusedField === 'displayName' }">
          <wd-icon
            name="edit-outline"
            size="16px"
            :color="focusedField === 'displayName' ? 'var(--brand)' : 'var(--text-muted)'"
          />
          <input
            v-model="displayName"
            class="input-box__inner"
            placeholder="默认与用户名一致"
            placeholder-style="color: #8c8677; font-size: 14px;"
            confirm-type="next"
            @focus="focusedField = 'displayName'"
            @blur="focusedField = ''"
          />
        </view>
      </view>

      <view class="form-field">
        <text class="form-label">密码</text>
        <view class="input-box" :class="{ 'is-focused': focusedField === 'password' }">
          <wd-icon
            name="lock-on"
            size="16px"
            :color="focusedField === 'password' ? 'var(--brand)' : 'var(--text-muted)'"
          />
          <input
            v-model="password"
            class="input-box__inner"
            :password="!showPassword"
            :placeholder="mode === 'register' ? '请设置至少 8 位密码' : '请输入密码'"
            placeholder-style="color: #8c8677; font-size: 14px;"
            confirm-type="done"
            @focus="focusedField = 'password'"
            @blur="focusedField = ''"
            @confirm="handleSubmit"
          />
          <view class="input-box__toggle" @tap="showPassword = !showPassword">
            <text>{{ showPassword ? '隐藏' : '显示' }}</text>
          </view>
        </view>
      </view>

      <button
        class="pill-btn pill-btn--primary full-btn tap-scale submit-btn"
        :disabled="submitting"
        @tap="handleSubmit"
      >
        {{ submitting ? '正在进入…' : mode === 'login' ? '登录工作台' : '创建账号并进入' }}
      </button>
    </view>

    <view class="ai-card demo-card">
      <view class="demo-card__top">
        <wd-icon name="star-on" size="15px" color="var(--ai-accent)" />
        <text class="demo-card__title">免注册 · 零配置即刻体验</text>
      </view>
      <text class="demo-card__desc">
        一键生成隔离演示空间，内置 14 天四象限仿真任务、卡住任务、专注记录与复盘。
      </text>
      <button
        class="pill-btn pill-btn--ai full-btn tap-scale"
        :disabled="demoBusy"
        @tap="handleDemo"
      >
        {{ demoBusy ? '正在创建体验空间…' : '一键进入演示工作台' }}
      </button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const auth = useAuthStore()
const ui = useUiStore()
const mode = ref<'login' | 'register'>('login')
const username = ref('')
const displayName = ref('')
const password = ref('')
const showPassword = ref(false)
const focusedField = ref<'' | 'username' | 'displayName' | 'password'>('')
const errorMsg = ref('')
const submitting = ref(false)
const demoBusy = ref(false)

function switchMode(next: 'login' | 'register') {
  mode.value = next
  errorMsg.value = ''
}

async function handleSubmit() {
  errorMsg.value = ''
  const cleanUser = username.value.trim()
  if (!cleanUser || !password.value) {
    errorMsg.value = '请输入用户名和密码'
    return
  }
  if (mode.value === 'register') {
    if (!/^[a-zA-Z0-9_]{3,32}$/.test(cleanUser)) {
      errorMsg.value = '用户名需为 3-32 位字母、数字或下划线'
      return
    }
    if (password.value.length < 8) {
      errorMsg.value = '密码长度至少 8 位'
      return
    }
  }
  submitting.value = true
  try {
    if (mode.value === 'login') {
      await auth.login(cleanUser, password.value)
    } else {
      await auth.register(cleanUser, displayName.value.trim() || cleanUser, password.value)
    }
    uni.reLaunch({ url: '/pages/today/index' })
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '操作失败，请重试'
  } finally {
    submitting.value = false
  }
}

async function handleDemo() {
  errorMsg.value = ''
  demoBusy.value = true
  try {
    await auth.startDemo()
    uni.reLaunch({ url: '/pages/today/index' })
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : '无法进入演示工作台'
  } finally {
    demoBusy.value = false
  }
}
</script>

<style scoped lang="scss">
.login-shell {
  min-height: 100vh;
  background: var(--bg-canvas);
  padding: calc(env(safe-area-inset-top) + 46px) 20px 36px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

/* #ifdef H5 */
@media (min-width: 540px) {
  .login-shell {
    max-width: var(--mobile-frame-width);
    margin: 0 auto;
    border-left: 1px solid var(--border-hair);
    border-right: 1px solid var(--border-hair);
    box-shadow: var(--shadow-frame);
  }
}
/* #endif */

.login-hero {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 0 4px;
}

.brand-badge {
  width: 44px;
  height: 44px;
  border-radius: 14px;
  background: var(--bg-card);
  border: 1px solid var(--border-hair);
  box-shadow: var(--shadow-card);
  padding: 9px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  margin-bottom: 6px;
}

.brand-badge__dot {
  border-radius: 4px;
}
.brand-badge__dot--1 { background: var(--q1); }
.brand-badge__dot--2 { background: var(--q2); }
.brand-badge__dot--3 { background: var(--q3); }
.brand-badge__dot--4 { background: var(--q4); }

.login-brand {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--brand);
}

.login-title {
  font-size: 26px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--text-primary);
}

.login-sub {
  font-size: 13.5px;
  color: var(--text-secondary);
}

.login-card {
  padding: 20px 18px;
  display: flex;
  flex-direction: column;
  gap: 15px;
}

.seg-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding: 4px;
  border-radius: var(--radius-md);
  background: var(--bg-subtle);
  border: 1px solid var(--border-hair);
}

.seg-tabs__item {
  height: 36px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text-secondary);
  transition: background-color 150ms ease, color 150ms ease;
}

.seg-tabs__item.is-on {
  background: var(--bg-card);
  color: var(--text-primary);
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
}

.error-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: var(--danger-soft);
  border: 1px solid var(--danger-border);
  color: var(--danger);
  font-size: 13px;
  line-height: 1.45;
}

.error-banner__text {
  flex: 1;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.form-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-secondary);
  padding-left: 2px;
}

.input-box {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 46px;
  padding: 0 13px;
  border-radius: 12px;
  background: var(--input-bg);
  border: 1.5px solid var(--border-input);
  transition: border-color 160ms ease, background-color 160ms ease, box-shadow 160ms ease;
}

.input-box.is-focused {
  background: var(--bg-card);
  border-color: var(--brand);
  box-shadow: 0 0 0 3px var(--input-focus-ring);
}

.input-box__inner {
  flex: 1;
  min-width: 0;
  height: 42px;
  line-height: 42px;
  font-size: 14.5px;
  color: var(--text-primary);
  background: transparent;
}

.input-box__action {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 4px;
}

.input-box__toggle {
  padding: 4px 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--brand);
  flex-shrink: 0;
}

.submit-btn {
  margin-top: 4px;
}

.demo-card {
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.demo-card__top {
  display: flex;
  align-items: center;
  gap: 6px;
}

.demo-card__title {
  font-size: 14.5px;
  font-weight: 700;
  color: var(--ai-accent);
}

.demo-card__desc {
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--text-secondary);
}

.full-btn {
  width: 100%;
  min-height: 46px;
}
</style>
