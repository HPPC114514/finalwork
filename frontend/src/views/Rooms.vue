<script setup lang="ts">
import { Star, Plug, LayoutGrid, List } from "@lucide/vue";
import { days, periods, end } from "../models/data";
import { useRooms } from "../viewmodels/rooms";
import Filters from "../components/Filters.vue";
import Modal from "../components/Modal.vue";
const {
  f,
  defaults,
  matrix,
  detail,
  state,
  fav,
  toggle,
  list,
  groups,
  invalid,
  sections,
  show,
  buildings,
  loading,
  failure,
  retry,
} = useRooms();
</script>
<template>
  <Filters :count="list.length" :invalid="invalid"
    ><template #quick
      ><label class="quick flex-1"
        ><input type="search" v-model="f.q" placeholder="搜索教室号" /></label
    ></template>
    <label
      >星期<select v-model="f.day">
        <option v-for="(d, i) in days" :value="i + 1">{{ d }}</option>
      </select></label
    >
    <label
      >查询方式<select v-model="f.custom">
        <option :value="false">按节次</option>
        <option :value="true">按时间</option>
      </select></label
    >
    <template v-if="f.custom"
      ><label>开始<input type="time" v-model="f.start" /></label
      ><label>结束<input type="time" v-model="f.stop" /></label
    ></template>
    <template v-else
      ><label
        >开始节次<select v-model="f.a">
          <option v-for="(p, i) in periods" :value="i + 1">
            {{ i + 1 }} · {{ p }}
          </option>
        </select></label
      ><label
        >结束节次<select v-model="f.b">
          <option v-for="(_, i) in periods" :value="i + 1">
            {{ i + 1 }} · {{ end(i + 1) }}
          </option>
        </select></label
      ></template
    >
    <label
      >教学楼<select v-model="f.building">
        <option value="">全部教学楼</option>
        <option v-for="b in buildings">{{ b }}</option>
      </select></label
    >
    <label>教室号<input v-model="f.q" placeholder="搜索教室号" /></label>
    <label><input type="checkbox" v-model="f.power" />仅看有插座</label
    ><label v-if="!matrix"
      ><input type="checkbox" v-model="f.free" />仅看空闲</label
    ><button class="link" @click="f = defaults()">重置筛选</button>
  </Filters>
  <div class="toolbar">
    <h3>{{ invalid ? 0 : list.length }} 间教室</h3>
    <select aria-label="排序" class="compact" v-model="f.sort">
      <option value="seats">座位最多</option>
      <option value="dorm">离宿舍最近</option>
      <option value="library">离图书馆最近</option>
    </select>
    <div class="switch ml-auto">
      <button
        aria-label="列表"
        :class="{ on: !matrix }"
        @click="matrix = false"
      >
        <List /></button
      ><button
        aria-label="楼层矩阵"
        :class="{ on: matrix }"
        @click="matrix = true"
      >
        <LayoutGrid />
      </button>
    </div>
  </div>
  <em v-if="invalid">请填写完整时段，结束时间须晚于开始时间。</em>
  <p v-else-if="loading">正在查询教室…</p>
  <p v-else-if="failure">
    {{ failure }} <button @click="retry++">重试</button>
  </p>
  <div class="empty" v-else-if="!list.length">
    没有匹配的教室
    <button class="link" @click="f = defaults()">重置筛选</button>
  </div>
  <template v-else
    ><p v-if="matrix" class="mb-4">
      楼层视图显示所选时段的全部状态，收藏在各层置顶。
    </p>
    <section
      v-for="(items, title) in matrix ? groups : { 全部: list }"
      class="mb-6"
    >
      <h3 v-if="matrix" class="mb-3">{{ title }}</h3>
      <div :class="matrix ? 'matrix' : 'stack'">
        <article
          v-for="r in items"
          :class="['room panel', matrix ? state(r) : '']"
        >
          <button class="roomInfo" @click="show(r)">
            <b>{{
              matrix ? r.roomNumber : r.buildingName + " " + r.roomNumber
            }}</b><span class="tag" :class="state(r)">{{ state(r) }}</span>
            <span v-if="!matrix"
              >{{ r.floor }} 层 · {{ r.capacity }} 座 · {{ r.openTime }}</span
            ><span v-if="!matrix"
              >距宿舍 {{ r.distanceDorm }} m · 距图书馆
              {{ r.distanceLibrary }} m</span
            ><Plug v-if="r.hasSocket" /><span v-else-if="!matrix">无插座</span>
          </button>
          <button aria-label="收藏教室" @click="toggle(r)">
            <Star :class="{ gold: fav(r) }" />
          </button>
        </article>
      </div></section
  ></template>
  <Modal
    v-if="detail"
    :title="detail.buildingName + ' ' + detail.roomNumber"
    @close="detail = undefined"
    ><p>
      {{ detail.floor }} 层 · {{ detail.capacity }} 座 · {{ detail.openTime }} ·
      {{ detail.hasSocket ? "有" : "无" }}插座
    </p>
    <p>
      距宿舍 {{ detail.distanceDorm }} m · 距图书馆
      {{ detail.distanceLibrary }} m
    </p>
    <h3 class="my-4">{{ days[f.day - 1] }}全天占用</h3>
    <div class="grid grid-cols-3 gap-2">
      <div v-for="(p, i) in periods" class="tag" :class="sections[i]">
        第 {{ i + 1 }} 节 · {{ sections[i]
        }}<small>{{ p }}–{{ end(i + 1) }}</small>
      </div>
    </div></Modal
  >
</template>
