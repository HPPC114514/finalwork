<script setup lang="ts">
import { categoryBadge, type Book } from "../models/data";
defineProps<{ book: Book }>();
const palette: Record<string, string> = {
  book: "#2855a5",
  digital: "#127b78",
  daily: "#a25832",
  sports: "#559d32",
  other: "#704e98",
};
</script>
<template>
  <div class="cover">
    <img v-if="book.cover" :src="book.cover" :alt="book.name" />
    <div
      v-else
      :style="{
        '--ink':
          palette[book.category] ||
          ['#2855a5', '#127b78', '#a25832', '#704e98', '#315277'][
            book.name.charCodeAt(0) % 5
          ],
      }"
    >
      <small>{{ categoryBadge(book.category) }}</small
      >{{ book.name }}<small v-if="book.category === 'book'">{{ book.author }}</small>
    </div>
  </div>
</template>
