import { defineStore } from 'pinia'
import { ref } from 'vue'
import { luminaApi } from '@/api/lumina'
import type { Task, TodayTasks } from '@/api/types'

export const useTaskStore = defineStore('tasks', () => {
  const todayData = ref<TodayTasks | null>(null)
  const allTasks = ref<Task[]>([])
  const loading = ref(false)
  const focusTask = ref<Task | null>(null)

  async function refreshAll() {
    loading.value = true
    try {
      const [today, all] = await Promise.all([luminaApi.today(), luminaApi.tasks()])
      todayData.value = today
      allTasks.value = all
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
    focusTask,
    refreshAll,
    setFocusTask,
  }
})
