<script setup lang="ts">
import { watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import {
  Plus,
  Heart,
  List,
  LayoutGrid,
  Copy,
  MessageSquare,
} from "@lucide/vue";
import Avatar from "../components/Avatar.vue";
import Cover from "../components/Cover.vue";
import Filters from "../components/Filters.vue";
import Modal from "../components/Modal.vue";
import {
  categoryLabel,
  grades,
  marketCategories,
  marketCategoryValues,
  type MarketCategory,
} from "../models/data";
import { useBooks } from "../viewmodels/books";
import { useChat } from "../viewmodels/chat";

const route = useRoute();
const router = useRouter();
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
const { unreadTotal, openInbox, startChatForItem } = useChat();

const tabs: { key: "" | MarketCategory; label: string }[] = [
  { key: "", label: "全部" },
  ...marketCategories.map((c) => ({ key: c.key, label: c.label })),
];

watch(
  () => route.query.category,
  (raw) => {
    const value = typeof raw === "string" ? raw : "";
    f.value.category = (marketCategoryValues as readonly string[]).includes(
      value,
    )
      ? (value as MarketCategory)
      : "";
  },
  { immediate: true },
);

function selectCategory(key: "" | MarketCategory, event?: Event) {
  f.value.category = key;
  void router.replace({
    path: "/market",
    query: key ? { category: key } : {},
  });
  const el = event?.currentTarget as HTMLElement | undefined;
  el?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function resetFilters() {
  f.value = defaults(f.value.category);
}

function chatWithSeller(itemId: string) {
  detail.value = undefined;
  void startChatForItem(itemId);
}
</script>
<template>
  <div class="market-tabs-wrap" role="tablist" aria-label="市集分类">
    <button
      v-for="tab in tabs"
      :key="tab.key || 'all'"
      type="button"
      role="tab"
      class="market-tab"
      :aria-selected="f.category === tab.key"
      @click="selectCategory(tab.key, $event)"
    >
      {{ tab.label }}
    </button>
  </div>

  <Filters :count="list.length" :invalid="invalid"
    ><template #quick
      ><label class="quick flex-1"
        ><input
          type="search"
          v-model="f.q"
          :placeholder="
            f.category === 'book'
              ? '搜索书名、作者或课程'
              : '搜索名称、描述或课程'
          " /></label
    ></template>
    <label class="col-span-2"
      >关键词<input
        :placeholder="
          f.category === 'book'
            ? '书名、作者或对应课程'
            : '名称、描述、作者或对应课程'
        "
        v-model="f.q"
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
        <option v-for="g in grades" :key="g">{{ g }}</option>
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
    ><button class="link" @click="resetFilters">重置筛选</button>
  </Filters>

  <div class="toolbar">
    <h3>
      {{ invalid ? 0 : list.length }}
      {{ f.category === "book" ? "本教材" : "件闲置" }}
    </h3>
    <button class="btn inbox-btn ml-auto" type="button" @click="openInbox">
      <MessageSquare />我的消息<b v-if="unreadTotal > 0" class="unread-badge">{{
        unreadTotal > 99 ? "99+" : unreadTotal
      }}</b>
    </button>
    <div class="switch">
      <button aria-label="卡片" :class="{ on: grid }" @click="grid = true">
        <LayoutGrid /></button
      ><button aria-label="列表" :class="{ on: !grid }" @click="grid = false">
        <List />
      </button>
    </div>
    <button class="btn primary" @click="edit()">
      <Plus />{{ f.category === "book" ? "发布书目" : "发布闲置" }}
    </button>
  </div>

  <em v-if="invalid">价格不能为负数，最高价不能低于最低价。</em>
  <div class="empty" v-else-if="!list.length">
    暂无匹配的闲置物品
    <button class="link" @click="resetFilters">重置筛选</button>
  </div>
  <div v-else :class="grid ? 'shelf' : 'stack compactList'">
    <article class="book panel" v-for="b in list" :key="b.id">
      <button class="bookInfo" @click="show(b)">
        <Cover :book="b" />
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <span class="tag 未开放 shrink-0">{{
              categoryLabel(b.category)
            }}</span>
            <h3 class="truncate">{{ b.name }}</h3>
          </div>
          <p class="truncate">
            {{
              b.category === "book"
                ? [b.author, b.subject].filter(Boolean).join(" · ") || "二手教材"
                : b.description || "校内闲置"
            }}
          </p>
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
      <button class="heart" aria-label="收藏物品" @click="update(b, 'fav')">
        <Heart :class="{ red: b.favorite }" />
      </button>
    </article>
  </div>

  <Modal v-if="detail" :title="detail.name" @close="detail = undefined"
    ><div class="stack">
      <Cover :book="detail" />
      <h3>
        <span class="tag 未开放">{{ categoryLabel(detail.category) }}</span>
        ¥{{ detail.price }} · {{ detail.grade }} ·
        {{ detail.hidden ? "已下架" : detail.sold ? "已售" : "在售" }}
      </h3>
      <p v-if="detail.category === 'book'">
        {{ [detail.author, detail.subject].filter(Boolean).join(" · ") }}
      </p>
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
      <div class="detail-cta-row">
        <button
          v-if="!detail.mine"
          class="btn primary flex-1"
          type="button"
          @click="chatWithSeller(detail.id)"
        >
          <MessageSquare />在线聊聊
        </button>
        <button
          class="btn flex-1"
          :class="{ primary: detail.mine }"
          type="button"
          @click="copy(detail.contact)"
        >
          <Copy />复制联系方式
        </button>
      </div>
      <div v-if="detail.mine" class="flex justify-between">
        <button class="link" @click="edit(detail)">编辑</button
        ><button @click="update(detail, 'sold')">
          {{ detail.sold || detail.hidden ? "重新上架" : "标记已售" }}</button
        ><button v-if="!detail.hidden" @click="update(detail, 'hide')">
          下架</button
        ><button class="danger" @click="update(detail, 'remove')">
          删除
        </button>
      </div>
    </div></Modal
  >

  <Modal
    v-if="draft"
    :title="
      editing
        ? draft.category === 'book'
          ? '编辑书目'
          : '编辑闲置'
        : draft.category === 'book'
          ? '发布书目'
          : '发布闲置'
    "
    @close="draft = undefined"
  >
    <form class="fields" @submit.prevent="submit">
      <label class="col-span-2"
        >分类<select v-model="draft.category">
          <option
            v-for="c in marketCategories"
            :key="c.key"
            :value="c.key"
          >
            {{ c.label }}
          </option>
        </select></label
      >
      <label
        >{{ draft.category === "book" ? "书名" : "物品名称"
        }}<input v-model="draft.name" maxlength="60" /><em>{{
          errors.name
        }}</em></label
      >
      <label
        >联系方式<input v-model="draft.contact" maxlength="60" /><em>{{
          errors.contact
        }}</em></label
      >
      <template v-if="draft.category === 'book'">
        <label
          >作者<input v-model="draft.author" maxlength="60" /><em>{{
            errors.author
          }}</em></label
        >
        <label
          >对应课程<input v-model="draft.subject" maxlength="60" /><em>{{
            errors.subject
          }}</em></label
        >
      </template>
      <label
        >售价（元）<input
          type="number"
          step="0.01"
          v-model="draft.price"
        /><em>{{ errors.price }}</em></label
      >
      <label
        >成色<select v-model="draft.grade">
          <option v-for="g in grades" :key="g">{{ g }}</option>
        </select></label
      >
      <label class="col-span-2"
        >{{ draft.category === "book" ? "书况描述" : "物品描述"
        }}<textarea v-model="draft.description" maxlength="500" /><em>{{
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
        {{ draft.category === "book" ? "保存书目" : "保存闲置" }}
      </button>
    </form></Modal
  >
</template>
