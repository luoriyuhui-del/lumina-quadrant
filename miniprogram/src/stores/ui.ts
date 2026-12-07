import { defineStore } from 'pinia'
import { ref } from 'vue'
import { luminaApi } from '@/api/lumina'
import type { AiStatus, Quadrant, Task } from '@/api/types'

const THEME_KEY = 'lumina_mp_theme'
const CALM_KEY = 'lumina_mp_calm'

function syncDocumentTheme(isDark: boolean) {
  /* #ifdef H5 */
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light'
  }
  /* #endif */
}

export const useUiStore = defineStore('ui', () => {
  const dark = ref(false)
  const calmMode = ref(false)
  const captureOpen = ref(false)
  const captureDefaultQuadrant = ref<Quadrant>('Q2')
  const profileOpen = ref(false)
  const stuckTask = ref<Task | null>(null)
  const quadrantPickerTask = ref<Task | null>(null)
  const aiStatus = ref<AiStatus | null>(null)

  function hydrate() {
    try {
      dark.value = uni.getStorageSync(THEME_KEY) === 'dark'
      calmMode.value = uni.getStorageSync(CALM_KEY) === '1'
    } catch {
      dark.value = false
      calmMode.value = false
    }
    syncDocumentTheme(dark.value)
  }

  function toggleCalmMode() {
    calmMode.value = !calmMode.value
    try {
      uni.setStorageSync(CALM_KEY, calmMode.value ? '1' : '0')
    } catch {
      // ignore
    }
  }

  function toggleDark() {
    dark.value = !dark.value
    syncDocumentTheme(dark.value)
    try {
      uni.setStorageSync(THEME_KEY, dark.value ? 'dark' : 'light')
    } catch {
      // ignore
    }
  }

  function openCapture(quadrant: Quadrant = 'Q2') {
    captureDefaultQuadrant.value = quadrant
    captureOpen.value = true
  }

  function closeCapture() {
    captureOpen.value = false
  }

  function openStuckCoach(task: Task) {
    stuckTask.value = task
  }

  function closeStuckCoach() {
    stuckTask.value = null
  }

  function openQuadrantPicker(task: Task) {
    quadrantPickerTask.value = task
  }

  function closeQuadrantPicker() {
    quadrantPickerTask.value = null
  }

  async function refreshAiStatus() {
    try {
      aiStatus.value = await luminaApi.aiStatus()
    } catch {
      // ignore
    }
  }

  return {
    dark,
    calmMode,
    captureOpen,
    captureDefaultQuadrant,
    profileOpen,
    stuckTask,
    quadrantPickerTask,
    aiStatus,
    hydrate,
    toggleDark,
    toggleCalmMode,
    openCapture,
    closeCapture,
    openStuckCoach,
    closeStuckCoach,
    openQuadrantPicker,
    closeQuadrantPicker,
    refreshAiStatus,
  }
})
