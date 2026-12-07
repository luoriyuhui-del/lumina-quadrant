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
  height: 210px;
  pointer-events: none;
  z-index: 0;
  opacity: 0.65;
  transition: background 680ms ease, opacity 480ms ease;
}

/* #ifdef H5 */
@media (min-width: 540px) {
  .mp-ambient {
    max-width: var(--mobile-frame-width);
    margin: 0 auto;
  }
}
/* #endif */

.mp-ambient--neutral {
  background: radial-gradient(
    ellipse 80% 65% at 50% -20%,
    rgba(47, 106, 141, 0.08) 0%,
    rgba(47, 106, 141, 0) 75%
  );
}

.mp-ambient--Q1 {
  background: radial-gradient(
    ellipse 80% 65% at 50% -20%,
    rgba(166, 62, 56, 0.1) 0%,
    rgba(166, 62, 56, 0) 75%
  );
}

.mp-ambient--Q2 {
  background: radial-gradient(
    ellipse 80% 65% at 50% -20%,
    rgba(45, 100, 132, 0.1) 0%,
    rgba(45, 100, 132, 0) 75%
  );
}

.mp-ambient--Q3 {
  background: radial-gradient(
    ellipse 80% 65% at 50% -20%,
    rgba(138, 95, 20, 0.1) 0%,
    rgba(138, 95, 20, 0) 75%
  );
}

.mp-ambient--Q4 {
  background: radial-gradient(
    ellipse 80% 65% at 50% -20%,
    rgba(47, 122, 88, 0.11) 0%,
    rgba(47, 122, 88, 0) 75%
  );
}

.mp-ambient--ai {
  background: radial-gradient(
    ellipse 80% 65% at 50% -20%,
    rgba(124, 86, 40, 0.12) 0%,
    rgba(124, 86, 40, 0) 75%
  );
}
</style>
