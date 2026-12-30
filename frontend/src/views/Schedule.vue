<script setup lang="ts">
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  MapPin,
  Clock3,
  BellRing,
  UserRound,
} from "@lucide/vue";
import { days, periods, end, rules } from "../models/data";
import { today } from "../viewmodels/store";
import { useSchedule } from "../viewmodels/schedule";
import Modal from "../components/Modal.vue";
const {
  current,
  week,
  day,
  setting,
  setWeek,
  dates,
  rows,
  reminder,
  draft,
  errors,
  editing,
  edit,
  submit,
  color,
} = useSchedule();
const ranges = {
  start: "开始节次",
  stop: "结束节次",
  from: "开始周",
  to: "结束周",
};
</script>
<template>
  <section class="hero">
    <div class="flex items-center gap-2 font-medium">
      <BellRing />{{ reminder.label }}
    </div>
    <div class="flex items-center gap-3 my-1">
      <strong>{{ reminder.title }}</strong
      ><b v-if="reminder.left">{{ reminder.left }}</b>
    </div>
    <div class="flex items-center gap-2 text-sm">
      <Clock3 v-if="reminder.left" :size="16" />{{ reminder.detail }}
    </div>
  </section>
  <div class="toolbar">
    <div class="flex gap-1 items-center">
      <button aria-label="上一周" :disabled="week === 1" @click="week--">
        <ChevronLeft />
      </button>
      <label class="week"
        >第 {{ week }} 周<ChevronDown :size="16" /><select
          v-model="week"
          aria-label="选择周次"
        >
          <option v-for="w in 20" :value="w">第 {{ w }} 周</option>
        </select></label
      >
      <button aria-label="下一周" :disabled="week === 20" @click="week++">
        <ChevronRight />
      </button>
    </div>
    <button
      class="btn"
      @click="
        week = current;
        day = today;
      "
    >
      本周
    </button>
    <button class="link" @click="setting = current">校准周次</button>
    <button class="btn primary ml-auto" @click="edit()">
      <Plus />添加课程
    </button>
  </div>
  <div class="calendar panel">
    <div class="corner">节次</div>
    <button
      v-for="(d, i) in days"
      class="weekday"
      :class="{
        current: week === current && today === i + 1,
        chosen: day === i + 1,
      }"
      @click="day = i + 1"
    >
      {{ d }}<small>{{ dates[i] }}</small>
    </button>
    <template v-for="(p, i) in periods"
      ><div class="slot" :style="{ gridRow: i + 2, gridColumn: 1 }">
        {{ i + 1 }}<small>{{ p }}<br />{{ end(i + 1) }}</small>
      </div>
      <div
        v-for="j in 7"
        class="cell"
        :style="{ gridRow: i + 2, gridColumn: j + 1 }"
        :class="{
          highlight: week === current && today === j,
          selected: j === day,
        }"
      ></div
    ></template>
    <button
      v-for="c in rows"
      :key="c.id"
      class="course"
      :class="[
        'tone' + color(c.name),
        { selected: c.day === day, short: c.start === c.stop },
      ]"
      :style="{
        gridColumn: c.day + 1,
        gridRow: c.start + 1 + ' / ' + (c.stop + 2),
      }"
      @click="edit(c)"
    >
      <b>{{ c.name }}</b><span><MapPin />{{ c.place }}</span
      ><span><UserRound />{{ c.teacher }}</span>
    </button>
    <div
      v-if="!rows.length"
      class="empty absolute top-24 left-1/2 -translate-x-1/2"
    >
      <p>本周暂无课程</p>
      <button class="link" @click="edit()">去添加课程</button>
    </div>
    <div
      v-else-if="!rows.some((c) => c.day === day)"
      class="day-empty empty absolute top-24 left-1/2 -translate-x-1/2"
    >
      当天暂无课程<button class="link" @click="edit()">去添加课程</button>
    </div>
  </div>
  <Modal v-if="setting" title="校准当前周次" @close="setting = 0"
    ><label
      >今天所在的教学周<select v-model="setting">
        <option v-for="w in 20" :value="w">第 {{ w }} 周</option>
      </select></label
    ><button class="btn primary mt-5" @click="setWeek">保存</button></Modal
  >
  <Modal
    v-if="draft"
    :title="editing ? '编辑课程' : '添加课程'"
    @close="draft = undefined"
  >
    <form class="fields" @submit.prevent="submit()">
      <label
        v-for="(title, k) in {
          name: '课程名',
          teacher: '授课教师',
          place: '上课地点',
        }"
        :class="{ 'col-span-2': k === 'name' }"
        >{{ title }}<input v-model="draft[k]" maxlength="60" /><em>{{
          errors[k]
        }}</em></label
      >
      <label
        >星期<select v-model="draft.day">
          <option v-for="(d, i) in days" :value="i + 1">{{ d }}</option>
        </select></label
      >
      <label
        >重复规则<select v-model="draft.rule">
          <option v-for="r in rules">{{ r }}</option></select
        ><em>{{ errors.rule }}</em></label
      >
      <label v-for="(title, k) in ranges"
        >{{ title
        }}<select v-model="draft[k]">
          <option
            v-for="n in k === 'start' || k === 'stop' ? periods.length : 20"
            :value="n"
          >
            {{ n }}
          </option></select
        ><em>{{ errors[k] }}</em></label
      >
      <div class="actions">
        <button
          type="button"
          v-if="editing"
          class="danger"
          @click="submit(true)"
        >
          删除课程</button
        ><button class="btn primary ml-auto">保存课程</button>
      </div>
    </form></Modal
  >
</template>
