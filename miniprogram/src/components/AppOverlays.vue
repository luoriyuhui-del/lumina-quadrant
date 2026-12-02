<template>
  <QuickCaptureSheet @saved="$emit('changed')" />
  <StuckCoachSheet @changed="$emit('changed')" />
  <QuadrantPickerSheet @changed="$emit('changed')" />
  <ProfileSheet @changed="$emit('changed')" />
</template>

<script setup lang="ts">
import QuickCaptureSheet from './QuickCaptureSheet.vue'
import StuckCoachSheet from './StuckCoachSheet.vue'
import QuadrantPickerSheet from './QuadrantPickerSheet.vue'
import ProfileSheet from './ProfileSheet.vue'

defineEmits<{
  changed: []
}>()
</script>
