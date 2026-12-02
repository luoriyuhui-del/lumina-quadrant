<script setup lang="ts">
import { onLaunch } from '@dcloudio/uni-app'
import { useAuthStore } from './stores/auth'
import { useUiStore } from './stores/ui'

onLaunch(() => {
  const ui = useUiStore()
  ui.hydrate()
  const auth = useAuthStore()
  auth.hydrate()
})
</script>

<style lang="scss">
@import './styles/tokens.scss';
@import './styles/global.scss';
</style>
