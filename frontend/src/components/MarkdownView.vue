<script setup lang="ts">
import { ref, watch } from "vue";
import { renderSafeMarkdown } from "../lib/markdown";

const props = defineProps<{ source: string }>();
const container = ref<HTMLElement>();
let renderSeq = 0;

watch(
  [() => props.source, container],
  async ([md, el]) => {
    if (!el) return;
    const seq = ++renderSeq;
    await renderSafeMarkdown(el, md);
    if (seq !== renderSeq && el === container.value) {
      await renderSafeMarkdown(el, props.source);
    }
  },
  { immediate: true, flush: "post" },
);
</script>
<template>
  <div ref="container" class="markdown-body" />
</template>
