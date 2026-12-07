<template>
  <view
    v-if="!calm"
    class="mp-ambient"
    :class="`mp-ambient--${tone}`"
    aria-hidden="true"
  />
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    tone?: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'ai' | 'neutral'
    calm?: boolean
  }>(),
  {
    tone: 'neutral',
    calm: false,
  },
)
</script>

<style scoped lang="scss">
.mp-ambient {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 240px;
  pointer-events: none;
  z-index: 0;
  opacity: 0.72;
  transition: background 680ms ease, opacity 480ms ease;
}

.mp-ambient--neutral {
  background: radial-gradient(
    ellipse 85% 70% at 50% -18%,
    rgba(59, 111, 245, 0.11) 0%,
    rgba(59, 111, 245, 0) 75%
  );
}

.mp-ambient--Q1 {
  background: radial-gradient(
    ellipse 85% 70% at 50% -18%,
    rgba(239, 68, 68, 0.14) 0%,
    rgba(239, 68, 68, 0) 75%
  );
}

.mp-ambient--Q2 {
  background: radial-gradient(
    ellipse 85% 70% at 50% -18%,
    rgba(59, 111, 245, 0.15) 0%,
    rgba(59, 111, 245, 0) 75%
  );
}

.mp-ambient--Q3 {
  background: radial-gradient(
    ellipse 85% 70% at 50% -18%,
    rgba(245, 158, 11, 0.14) 0%,
    rgba(245, 158, 11, 0) 75%
  );
}

.mp-ambient--Q4 {
  background: radial-gradient(
    ellipse 85% 70% at 50% -18%,
    rgba(16, 185, 129, 0.13) 0%,
    rgba(16, 185, 129, 0) 75%
  );
}

.mp-ambient--ai {
  background: radial-gradient(
    ellipse 85% 70% at 50% -18%,
    rgba(99, 102, 241, 0.17) 0%,
    rgba(56, 189, 248, 0.05) 48%,
    rgba(99, 102, 241, 0) 78%
  );
}
</style>
