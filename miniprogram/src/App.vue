<script setup lang="ts">
import { onLaunch } from '@dcloudio/uni-app'
import { ApiError, isMpNetworkError } from './api/http'
import { luminaApi } from './api/lumina'
import { useAuthStore } from './stores/auth'
import { useTaskStore } from './stores/tasks'
import { useUiStore } from './stores/ui'
import { flushMpOfflineOutbox } from './utils/offlineOutbox'

onLaunch(() => {
  const ui = useUiStore()
  ui.hydrate()
  const auth = useAuthStore()
  auth.hydrate()

  if (typeof uni.onNetworkStatusChange === 'function') {
    uni.onNetworkStatusChange((res) => {
      if (res.isConnected && auth.user?.id) {
        void flushMpOfflineOutbox(
          auth.user.id,
          (payload, idempotencyKey) =>
            luminaApi.createTask(payload, { idempotencyKey }),
          isMpNetworkError,
          (reason) => reason instanceof ApiError && reason.status === 401,
        ).then((result) => {
          if (result.synced > 0) {
            uni.showToast({ title: `已同步 ${result.synced} 条离线速记`, icon: 'none' })
            void useTaskStore().refreshAll()
          }
        })
      }
    })
  }
})
</script>

<style lang="scss">
@import './styles/tokens.scss';
@import './styles/global.scss';
</style>
