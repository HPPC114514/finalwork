<script setup lang="ts">
import { Plus, Heart, List, LayoutGrid, Copy } from "@lucide/vue";
import Avatar from "../components/Avatar.vue";
import Cover from "../components/Cover.vue";
import Filters from "../components/Filters.vue";
import Modal from "../components/Modal.vue";
import { grades } from "../models/data";
import { useBooks } from "../viewmodels/books";
const {
  f,
  defaults,
  grid,
  detail,
  draft,
  errors,
  list,
  edit,
  show,
  editing,
  update,
  submit,
  upload,
  copy,
  loading,
  invalid,
} = useBooks();
</script>
<template>
  <Filters :count="list.length" :invalid="invalid"
    ><template #quick
      ><label class="quick flex-1"
        ><input
          type="search"
          v-model="f.q"
          placeholder="搜索书名、作者或课程" /></label
    ></template>
    <label class="col-span-2"
      >关键词<input placeholder="书名、作者或对应课程" v-model="f.q"
    /></label>
    <label
      >最低价<input
        type="number"
        min="0"
        placeholder="不限"
        v-model="f.low" /></label
    ><label
      >最高价<input type="number" min="0" placeholder="不限" v-model="f.high"
    /></label>
    <label
      >成色<select v-model="f.grade">
        <option value="">全部成色</option>
        <option v-for="g in grades">{{ g }}</option>
      </select></label
    >
    <label
      >状态<select v-model="f.sold">
        <option value="">全部状态</option>
        <option>在售</option>
        <option>已售</option>
        <option>已下架</option>
      </select></label
    >
    <label><input type="checkbox" v-model="f.fav" />仅看已收藏</label
    ><button class="link" @click="f = defaults()">重置筛选</button>
  </Filters>
  <div class="toolbar">
    <h3>{{ invalid ? 0 : list.length }} 本教材</h3>
    <div class="switch ml-auto">
      <button aria-label="卡片" :class="{ on: grid }" @click="grid = true">
        <LayoutGrid /></button
      ><button aria-label="列表" :class="{ on: !grid }" @click="grid = false">
        <List />
      </button>
    </div>
    <button class="btn primary" @click="edit()"><Plus />发布书目</button>
  </div>
  <em v-if="invalid">价格不能为负数，最高价不能低于最低价。</em>
  <div class="empty" v-else-if="!list.length">
    暂无匹配的书目
    <button class="link" @click="f = defaults()">重置筛选</button>
  </div>
  <div v-else :class="grid ? 'shelf' : 'stack compactList'">
    <article class="book panel" v-for="b in list" :key="b.id">
      <button class="bookInfo" @click="show(b)">
        <Cover :book="b" />
        <div class="min-w-0">
          <h3 class="truncate">{{ b.name }}</h3>
          <p class="truncate">{{ [b.author, b.subject].filter(Boolean).join(" · ") }}</p>
          <div class="flex gap-2 items-center mt-2">
            <strong>¥{{ b.price }}</strong
            ><small>{{ b.grade }}</small
            ><span
              class="tag"
              :class="b.hidden || b.sold ? '未开放' : '空闲'"
              >{{ b.hidden ? "已下架" : b.sold ? "已售" : "在售" }}</span
            >
          </div>
        </div>
      </button>
      <button class="heart" aria-label="收藏书目" @click="update(b, 'fav')">
        <Heart :class="{ red: b.favorite }" />
      </button>
    </article>
  </div>
  <Modal v-if="detail" :title="detail.name" @close="detail = undefined"
    ><div class="stack">
      <Cover :book="detail" />
      <h3>
        ¥{{ detail.price }} · {{ detail.grade }} ·
        {{ detail.hidden ? "已下架" : detail.sold ? "已售" : "在售" }}
      </h3>
      <p>{{ [detail.author, detail.subject].filter(Boolean).join(" · ") }}</p>
      <RouterLink
        v-if="detail.publisher"
        class="publisher-link"
        :to="'/u/' + encodeURIComponent(detail.publisher)"
        @click="detail = undefined"
      >
        <Avatar
          :src="detail.publisherAvatar"
          :name="detail.publisherName || detail.publisher"
          size="xs"
        />
        <span class="truncate">{{
          detail.publisherName || detail.publisher
        }}</span>
        <small>@{{ detail.publisher }}</small>
        <span class="link ml-auto">查看主页</span>
      </RouterLink>
      <div>{{ detail.description }}</div>
      <p>联系方式　{{ detail.contact }}</p>
      <button class="btn primary" @click="copy(detail.contact)">
        <Copy />复制联系方式
      </button>
      <div v-if="detail.mine" class="flex justify-between">
        <button class="link" @click="edit(detail)">编辑</button
        ><button @click="update(detail, 'sold')">
          {{ detail.sold || detail.hidden ? "重新上架" : "标记已售" }}</button
        ><button v-if="!detail.hidden" @click="update(detail, 'hide')">
          下架</button
        ><button class="danger" @click="update(detail, 'remove')">
          删除书目
        </button>
      </div>
    </div></Modal
  >
  <Modal
    v-if="draft"
    :title="editing ? '编辑书目' : '发布书目'"
    @close="draft = undefined"
  >
    <form class="fields" @submit.prevent="submit">
      <label
        v-for="(title, k) in {
          name: '书名',
          author: '作者',
          subject: '对应课程',
          contact: '联系方式',
        }"
        >{{ title }}<input v-model="draft[k]" maxlength="60" /><em>{{
          errors[k]
        }}</em></label
      >
      <label
        >售价（元）<input
          type="number"
          step="0.01"
          v-model="draft.price"
        /><em>{{ errors.price }}</em></label
      >
      <label
        >成色<select v-model="draft.grade">
          <option v-for="g in grades">{{ g }}</option>
        </select></label
      >
      <label class="col-span-2"
        >书况描述<textarea v-model="draft.description" maxlength="500" /><em>{{
          errors.description
        }}</em></label
      >
      <label class="col-span-2"
        >封面图（可选，最大 5 MB）<input
          type="file"
          :disabled="loading"
          accept="image/jpeg,image/png,image/webp"
          @change="upload($event.target as HTMLInputElement)"
        /><em>{{ errors.cover }}</em></label
      >
      <button
        v-if="draft.cover"
        type="button"
        @click="
          draft.cover = '';
          draft.coverKey = null;
        "
      >
        <img class="h-12" :src="draft.cover" />移除图片
      </button>
      <button class="btn primary col-span-2" :disabled="loading">
        保存书目
      </button>
    </form></Modal
  >
</template>
