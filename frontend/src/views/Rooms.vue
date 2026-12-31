<script setup lang="ts">
import {
  Star,
  Plug,
  LayoutGrid,
  List,
  Armchair,
  CheckCircle2,
  XCircle,
  Clock,
} from "@lucide/vue";
import { days, periods, end } from "../models/data";
import { reservationStatusLabels, useRooms } from "../viewmodels/rooms";
import Filters from "../components/Filters.vue";
import Modal from "../components/Modal.vue";

const {
  f,
  defaults,
  minDate,
  maxDate,
  isDemo,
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
  reservations,
  activeReservations,
  reservationsLoading,
  myDialog,
  openMyReservations,
  seatMap,
  seatLoading,
  seatError,
  selectedSeat,
  occupiedSeatSet,
  submitReserve,
  checkin,
  cancel,
  formatShanghaiTime,
} = useRooms();
</script>
<template>
  <Filters :count="list.length" :invalid="invalid"
    ><template #quick
      ><label class="quick flex-1"
        ><input type="search" v-model="f.q" placeholder="搜索教室号" /></label
    ></template>
    <label
      >预约日期<input
        type="date"
        v-model="f.date"
        :min="minDate"
        :max="maxDate"
    /></label>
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

  <section
    v-if="activeReservations.length > 0"
    class="res-banner panel mt-4"
    aria-label="当前有效预约"
  >
    <div v-for="item in activeReservations" :key="item.id" class="res-card">
      <div class="res-card-main">
        <strong>
          <Armchair :size="16" />
          {{ item.buildingName }} {{ item.roomNumber }} · {{ item.seatNo }} 号座
        </strong>
        <span class="res-badge" :class="'res-' + item.displayStatus">
          {{ reservationStatusLabels[item.displayStatus] }}
        </span>
        <small>
          {{ item.reserveDate }}（{{ days[item.weekday - 1] }}）第
          {{ item.startSection
          }}<template v-if="item.endSection !== item.startSection"
            >–{{ item.endSection }}</template
          >
          节（{{ item.slotStart }}–{{ item.slotEnd }}）
          <template v-if="item.displayStatus === 'pending'">
            · 请于 {{ formatShanghaiTime(item.checkinOpenAt) }}–{{
              formatShanghaiTime(item.checkinDeadlineAt)
            }}
            签到，超时自动释放
          </template>
        </small>
      </div>
      <div class="res-card-actions">
        <button
          v-if="item.canCheckIn"
          class="btn primary"
          @click="checkin(item.id)"
        >
          <CheckCircle2 />立即签到
        </button>
        <button
          v-else-if="item.displayStatus === 'pending'"
          class="btn"
          disabled
        >
          <Clock />{{ formatShanghaiTime(item.checkinOpenAt) }} 开放签到
        </button>
        <button v-if="item.canCancel" class="btn danger" @click="cancel(item)">
          <XCircle />取消预约
        </button>
      </div>
    </div>
  </section>

  <div class="toolbar">
    <h3>{{ invalid ? 0 : list.length }} 间教室</h3>
    <select aria-label="排序" class="compact" v-model="f.sort">
      <option value="seats">座位最多</option>
      <option value="dorm">离宿舍最近</option>
      <option value="library">离图书馆最近</option>
    </select>
    <button class="btn" @click="openMyReservations">
      <Armchair />我的预约<span
        v-if="activeReservations.length > 0"
        class="res-count"
        >{{ activeReservations.length }}</span
      >
    </button>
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
      楼层视图显示所选时段的全部状态，收藏在各层置顶。点击教室可查看全天占用并选座预约。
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
            }}</b
            ><span class="tag" :class="state(r)">{{ state(r) }}</span>
            <small
              v-if="
                matrix && state(r) === '空闲' && r.availableSeats !== undefined
              "
              >余 {{ r.availableSeats }} 座</small
            >
            <span v-if="!matrix"
              >{{ r.floor }} 层 ·
              <template
                v-if="state(r) === '空闲' && r.availableSeats !== undefined"
                >余座 {{ r.availableSeats }} / {{ r.capacity }}</template
              >
              <template v-else>{{ r.capacity }} 座</template>
              · {{ r.openTime }}</span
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
    wide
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
    </div>

    <div class="seat-section">
      <div class="seat-section-head">
        <h3>在线选座预约</h3>
        <small v-if="seatMap">
          {{ seatMap.date }} 第 {{ seatMap.startSection
          }}<template v-if="seatMap.endSection !== seatMap.startSection"
            >–{{ seatMap.endSection }}</template
          >
          节（{{ seatMap.slotStart }}–{{ seatMap.slotEnd }}）· 余座
          {{ seatMap.availableSeats }} / {{ seatMap.capacity }}
        </small>
      </div>
      <p v-if="seatLoading">正在加载座位图…</p>
      <p v-else-if="seatError" class="danger">{{ seatError }}</p>
      <p v-else-if="!seatMap">当前自定义时段未匹配到具体节次，请调整后选座。</p>
      <template v-else>
        <p v-if="seatMap.isDemo" class="seat-hint">
          演示账号仅供浏览座位，不可预约；请先点击右上角/左下角账号登录或注册后再选座。
        </p>
        <p v-else-if="seatMap.status === 'closed'" class="seat-hint">
          所选时段超出该教室开放时间（{{ detail.openTime }}），暂不可预约。
        </p>
        <p v-else-if="seatMap.status === 'occupied'" class="seat-hint">
          所选时段该教室有课程占用，暂不可预约。
        </p>
        <p v-else-if="seatMap.ended" class="seat-hint">
          所选时段已结束，请选择后续节次或未来日期。
        </p>
        <p v-else-if="seatMap.mySlotConflict" class="seat-hint">
          你在该时段已有其他教室的座位预约，同一时段不能重复占座。
        </p>
        <div
          v-else-if="seatMap.myReservation"
          class="res-card seat-my-res"
        >
          <div class="res-card-main">
            <strong>你已预约 {{ seatMap.myReservation.seatNo }} 号座</strong>
            <span
              class="res-badge"
              :class="'res-' + seatMap.myReservation.displayStatus"
            >
              {{ reservationStatusLabels[seatMap.myReservation.displayStatus] }}
            </span>
            <small v-if="seatMap.myReservation.displayStatus === 'pending'">
              签到窗口：{{
                formatShanghaiTime(seatMap.myReservation.checkinOpenAt)
              }}–{{
                formatShanghaiTime(seatMap.myReservation.checkinDeadlineAt)
              }}（超时自动释放）
            </small>
          </div>
          <div class="res-card-actions">
            <button
              v-if="seatMap.myReservation.canCheckIn"
              class="btn primary"
              @click="checkin(seatMap.myReservation.id)"
            >
              <CheckCircle2 />立即签到
            </button>
            <button
              v-if="seatMap.myReservation.canCancel"
              class="btn danger"
              @click="cancel(seatMap.myReservation)"
            >
              <XCircle />取消预约
            </button>
          </div>
        </div>

        <div class="seat-legend" aria-hidden="true">
          <span><i class="seat-dot available"></i>可选</span>
          <span><i class="seat-dot selected"></i>已选</span>
          <span><i class="seat-dot occupied"></i>已占</span>
          <span><i class="seat-dot mine"></i>我的</span>
        </div>

        <div
          class="seat-grid"
          role="radiogroup"
          :aria-label="detail.buildingName + ' ' + detail.roomNumber + ' 座位选择'"
        >
          <button
            v-for="seatNo in seatMap.capacity"
            :key="seatNo"
            type="button"
            role="radio"
            class="seat"
            :class="{
              mine: seatMap.mySeatNo === seatNo,
              occupied:
                seatMap.mySeatNo !== seatNo && occupiedSeatSet.has(seatNo),
              selected:
                selectedSeat === seatNo &&
                seatMap.mySeatNo !== seatNo &&
                !occupiedSeatSet.has(seatNo),
              available:
                seatMap.mySeatNo !== seatNo &&
                !occupiedSeatSet.has(seatNo) &&
                selectedSeat !== seatNo,
            }"
            :aria-checked="selectedSeat === seatNo"
            :aria-label="
              seatNo +
              ' 号座' +
              (seatMap.mySeatNo === seatNo
                ? '（我的预约）'
                : occupiedSeatSet.has(seatNo)
                  ? '（已占用）'
                  : '（可选）')
            "
            :disabled="!seatMap.canReserve || occupiedSeatSet.has(seatNo)"
            @click="selectedSeat = seatNo"
          >
            {{ seatNo }}
          </button>
        </div>

        <div class="seat-footer">
          <small>
            规则：提前预约需在开课前 15 分钟至开始后 15 分钟内签到；临场预约需在 15 分钟内签到，超时未签到自动释放座位。
          </small>
          <button
            v-if="seatMap.canReserve"
            type="button"
            class="btn primary"
            :disabled="!selectedSeat"
            @click="submitReserve"
          >
            <Armchair />{{
              selectedSeat ? `确认预约 ${selectedSeat} 号座` : "请先点击选择座位"
            }}
          </button>
        </div>
      </template>
    </div>
  </Modal>

  <Modal
    v-if="myDialog"
    wide
    title="我的座位预约"
    @close="myDialog = false"
  >
    <p v-if="isDemo" class="seat-hint">
      当前为演示账号，不支持座位预约。请先登录或注册个人账号后再使用。
    </p>
    <p v-else-if="reservationsLoading && !reservations.length">正在加载…</p>
    <div v-else-if="!reservations.length" class="empty">
      暂无座位预约记录
      <button class="link" @click="myDialog = false">去选座</button>
    </div>
    <div v-else class="stack">
      <div v-for="item in reservations" :key="item.id" class="res-card panel">
        <div class="res-card-main">
          <strong>
            {{ item.buildingName }} {{ item.roomNumber }} · {{ item.seatNo }} 号座
          </strong>
          <span class="res-badge" :class="'res-' + item.displayStatus">
            {{ reservationStatusLabels[item.displayStatus] }}
          </span>
          <small>
            {{ item.reserveDate }}（{{ days[item.weekday - 1] }}）第
            {{ item.startSection
            }}<template v-if="item.endSection !== item.startSection"
              >–{{ item.endSection }}</template
            >
            节（{{ item.slotStart }}–{{ item.slotEnd }}）
          </small>
          <small v-if="item.displayStatus === 'pending'">
            签到窗口：{{ formatShanghaiTime(item.checkinOpenAt) }}–{{
              formatShanghaiTime(item.checkinDeadlineAt)
            }}
          </small>
        </div>
        <div class="res-card-actions">
          <button
            v-if="item.canCheckIn"
            class="btn primary"
            @click="checkin(item.id)"
          >
            <CheckCircle2 />立即签到
          </button>
          <button
            v-if="item.canCancel"
            class="btn danger"
            @click="cancel(item)"
          >
            <XCircle />取消预约
          </button>
        </div>
      </div>
    </div>
  </Modal>
</template>
