<script setup lang="ts">
import { ref, onMounted } from "vue";
import { X } from "@lucide/vue";
defineProps<{ title: string; wide?: boolean }>();
defineEmits(["close"]);
const dialog = ref<HTMLDialogElement>();
onMounted(() => dialog.value?.showModal());
</script>
<template>
  <dialog
    ref="dialog"
    :class="{ wide }"
    :aria-label="title"
    @cancel.prevent="$emit('close')"
  >
    <div class="flex justify-between items-center mb-5">
      <h2>{{ title }}</h2>
      <button aria-label="关闭" @click="$emit('close')"><X /></button>
    </div>
    <slot /><slot name="feedback" />
  </dialog>
</template>
