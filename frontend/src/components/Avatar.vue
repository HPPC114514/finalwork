<script setup lang="ts">
import { computed } from "vue";
const props = withDefaults(
  defineProps<{
    src?: string | null;
    name: string;
    size?: "xs" | "sm" | "lg";
  }>(),
  { src: null, size: "sm" },
);
const initial = computed(() => {
  const clean = props.name.trim();
  return clean ? clean.charAt(0).toUpperCase() : "?";
});
const tone = computed(() => {
  const colors = ["#2864ed", "#129b87", "#8b5bda", "#d97724", "#db557f"];
  const code = initial.value.charCodeAt(0) || 0;
  return colors[code % colors.length];
});
</script>
<template>
  <span
    class="avatar"
    :class="'avatar-' + size"
    :style="src ? undefined : { background: tone }"
  >
    <img v-if="src" :src="src" :alt="name" loading="lazy" />
    <span v-else aria-hidden="true">{{ initial }}</span>
  </span>
</template>
