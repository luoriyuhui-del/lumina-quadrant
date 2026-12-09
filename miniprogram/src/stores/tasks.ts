import { defineStore } from 'pinia'
import { ref } from 'vue'
import { luminaApi } from '@/api/lumina'
import type { Task, TodayTasks } from '@/api/types'

export const useTaskStore = defineStore('tasks', () => {
  const todayData = ref<TodayTasks | null>(null)
  const allTasks = ref<Task[]>([])
  const loading = ref(false)
  const loaded = ref(false)
  const error = ref<string | null>(null)
  const focusTask = ref<Task | null>(null)

  async function refreshAll(): Promise<boolean> {
    loading.value = true
    error.value = null
    try {
      const [today, all] = await Promise.all([luminaApi.today(), luminaApi.tasks()])
      todayData.value = today
      allTasks.value = all
      loaded.value = true
      return true
    } catch (reason) {
      error.value =
        reason instanceof Error ? reason.message : '数据加载失败，请检查网络后重试'
      return false
    } finally {
      loading.value = false
    }
  }

  function setFocusTask(task: Task | null) {
    focusTask.value = task
  }

  return {
    todayData,
    allTasks,
    loading,
    loaded,
    error,
    focusTask,
    refreshAll,
    setFocusTask,
  }
})
