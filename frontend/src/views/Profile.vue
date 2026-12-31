<script setup lang="ts">
import { computed, onActivated, ref, watch } from "vue";
import { useRoute } from "vue-router";
import {
  Copy,
  Edit3,
  Eye,
  FileCode2,
  FileUp,
  ImagePlus,
  LayoutTemplate,
  MessageSquare,
  Trash2,
  UserRound,
} from "@lucide/vue";
import Avatar from "../components/Avatar.vue";
import Cover from "../components/Cover.vue";
import MarkdownView from "../components/MarkdownView.vue";
import Modal from "../components/Modal.vue";
import { categoryLabel, type Book } from "../models/data";
import { useChat } from "../viewmodels/chat";
import { useProfile } from "../viewmodels/profile";
import { notify } from "../viewmodels/store";

const route = useRoute();
const targetUsername = computed(() => {
  const raw = route.params.username;
  return typeof raw === "string" && raw.trim() ? raw.trim() : undefined;
});

const {
  data,
  books,
  loading,
  notFound,
  errorMsg,
  editing,
  preview,
  draft,
  errors,
  uploading,
  saving,
  load,
  startEdit,
  cancelEdit,
  uploadAvatar,
  importMarkdown,
  applyTemplate,
  saveProfile,
  shareLink,
} = useProfile(targetUsername);

const selectedBook = ref<Book>();
const { startChatForItem } = useChat();

function chatWithSeller(itemId: string) {
  selectedBook.value = undefined;
  void startChatForItem(itemId);
}

watch(
  () => route.fullPath,
  () => {
    if (route.path === "/profile" || route.path.startsWith("/u/")) {
      selectedBook.value = undefined;
      void load();
    }
  },
  { immediate: true },
);

onActivated(() => {
  if (!editing.value) void load();
});

const shownName = computed(() =>
  data.value ? data.value.displayName || data.value.username : "",
);

const joinedDate = computed(() => {
  if (!data.value?.createdAt) return "";
  const parsed = new Date(data.value.createdAt);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
});

async function copyContact(contact: string) {
  try {
    await navigator.clipboard.writeText(contact);
    notify("联系方式已复制");
  } catch {
    notify("复制失败，请手动复制");
  }
}
</script>
<template>
  <div v-if="loading && !data" class="empty" role="status">
    正在加载个人主页…
  </div>
  <div v-else-if="notFound" class="empty stack">
    <p>未找到该用户的个人主页。</p>
    <div class="flex justify-center gap-3">
      <RouterLink class="btn primary" to="/profile">回到我的主页</RouterLink>
      <RouterLink class="btn" to="/market">去逛二手市集</RouterLink>
    </div>
  </div>
  <div v-else-if="errorMsg && !data" class="empty stack">
    <p>{{ errorMsg }}</p>
    <div class="flex justify-center">
      <button class="btn primary" @click="load">重试</button>
    </div>
  </div>
  <div v-else-if="data" class="profile-layout">
    <section class="profile-side panel stack">
      <div class="profile-identity">
        <Avatar :src="data.avatarUrl" :name="shownName" size="lg" />
        <div class="profile-titles">
          <h2 class="profile-name">{{ shownName }}</h2>
          <div class="profile-handle-row">
            <span class="profile-handle">@{{ data.username }}</span>
            <span v-if="data.isDemo" class="tag 未开放">演示账号</span>
          </div>
        </div>
      </div>

      <p class="profile-bio" :class="{ muted: !data.bio }">
        {{ data.bio || "这个人很懒，还没有写个性签名。" }}
      </p>

      <div class="profile-meta">
        <span>在售 <strong>{{ data.stats.onSaleBooks }}</strong> 件</span>
        <span>已售 <strong>{{ data.stats.soldBooks }}</strong> 件</span>
        <span v-if="joinedDate">加入于 {{ joinedDate }}</span>
      </div>

      <div class="profile-actions">
        <button
          v-if="data.isOwner && !editing"
          class="btn primary"
          @click="startEdit"
        >
          <Edit3 />编辑主页
        </button>
        <button class="btn" @click="shareLink">
          <Copy />复制主页链接
        </button>
      </div>
    </section>

    <section class="profile-main stack">
      <form
        v-if="editing"
        class="panel profile-editor stack"
        @submit.prevent="saveProfile"
      >
        <div class="readme-head">
          <span class="readme-title"><Edit3 />编辑个人主页</span>
          <button type="button" class="link" @click="cancelEdit">取消</button>
        </div>

        <div class="avatar-editor">
          <Avatar
            :src="draft.avatar"
            :name="draft.displayName || data.username"
            size="lg"
          />
          <div class="stack">
            <div class="flex flex-wrap gap-2">
              <label class="btn cursor-pointer">
                <ImagePlus />{{ uploading ? "上传中…" : "上传头像" }}
                <input
                  hidden
                  type="file"
                  :disabled="uploading"
                  accept="image/jpeg,image/png,image/webp"
                  @change="uploadAvatar($event.target as HTMLInputElement)"
                />
              </label>
              <button
                v-if="draft.avatar"
                type="button"
                class="btn"
                @click="
                  draft.avatar = '';
                  draft.avatarKey = null;
                "
              >
                <Trash2 />移除头像
              </button>
            </div>
            <small>支持 JPG / PNG / WebP（最大 5 MB），会自动居中裁切为方形。</small>
            <em v-if="errors.avatar">{{ errors.avatar }}</em>
          </div>
        </div>

        <div class="fields">
          <label>
            显示名称（留空则显示用户名）
            <input
              v-model="draft.displayName"
              maxlength="32"
              placeholder="输入你想展示的名字"
            />
            <em>{{ errors.displayName }}</em>
          </label>
          <label>
            登录 ID（不可修改）
            <input :value="'@' + data.username" disabled />
          </label>
        </div>

        <label>
          <span class="flex justify-between">
            <span>个性签名</span>
            <small>{{ draft.bio.length }} / 160</small>
          </span>
          <textarea
            v-model="draft.bio"
            maxlength="160"
            placeholder="一句话介绍自己"
          />
          <em>{{ errors.bio }}</em>
        </label>

        <div class="stack">
          <div class="md-toolbar">
            <span class="readme-title"><FileCode2 />README.md</span>
            <div class="switch">
              <button
                type="button"
                :class="{ on: !preview }"
                @click="preview = false"
              >
                <Edit3 />编辑
              </button>
              <button
                type="button"
                :class="{ on: preview }"
                @click="preview = true"
              >
                <Eye />预览
              </button>
            </div>
            <label class="btn cursor-pointer">
              <FileUp />导入 .md
              <input
                hidden
                type="file"
                accept=".md,.markdown,.txt,text/markdown,text/plain"
                @change="importMarkdown($event.target as HTMLInputElement)"
              />
            </label>
            <button type="button" class="btn" @click="applyTemplate">
              <LayoutTemplate />插入模板
            </button>
          </div>

          <textarea
            v-if="!preview"
            v-model="draft.readmeMd"
            class="md-textarea"
            maxlength="10000"
            placeholder="使用 Markdown（支持标题、列表、表格、代码块、任务清单与链接）装饰你的个人主页…"
          />
          <div v-else class="panel md-preview">
            <MarkdownView v-if="draft.readmeMd.trim()" :source="draft.readmeMd" />
            <p v-else class="muted">暂无可预览的 README.md 内容。</p>
          </div>

          <div class="flex justify-between items-center">
            <em>{{ errors.readmeMd }}</em>
            <small>{{ draft.readmeMd.length }} / 10000</small>
          </div>
        </div>

        <div class="flex flex-wrap gap-3 justify-end">
          <button type="button" class="btn" @click="cancelEdit">取消</button>
          <button class="btn primary" :disabled="saving || uploading">
            {{ saving ? "保存中…" : "保存主页" }}
          </button>
        </div>
      </form>

      <template v-else>
        <article class="panel readme-card">
          <div class="readme-head">
            <span class="readme-title">
              <FileCode2 />{{ data.username }} / README.md
            </span>
            <button
              v-if="data.isOwner"
              class="link"
              @click="startEdit"
            >
              编辑
            </button>
          </div>
          <MarkdownView v-if="data.readmeMd" :source="data.readmeMd" />
          <div v-else class="readme-empty">
            <UserRound />
            <p>还没有用 README.md 装饰主页</p>
            <button
              v-if="data.isOwner"
              class="btn primary"
              @click="startEdit"
            >
              去编辑 README.md
            </button>
          </div>
        </article>

        <section class="stack">
          <div class="profile-section-head">
            <h3>在售闲置（{{ books.length }}）</h3>
            <RouterLink class="link" to="/market">查看全部市集</RouterLink>
          </div>
          <div v-if="!books.length" class="empty">
            暂无在售闲置
          </div>
          <div v-else class="shelf">
            <article class="book panel" v-for="b in books" :key="b.id">
              <button class="bookInfo" @click="selectedBook = b">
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
                        ? [b.author, b.subject].filter(Boolean).join(" · ") ||
                          "二手教材"
                        : b.description || "校内闲置"
                    }}
                  </p>
                  <div class="flex gap-2 items-center mt-2">
                    <strong>¥{{ b.price }}</strong>
                    <small>{{ b.grade }}</small>
                    <span class="tag 空闲">在售</span>
                  </div>
                </div>
              </button>
            </article>
          </div>
        </section>
      </template>
    </section>

    <Modal
      v-if="selectedBook"
      :title="selectedBook.name"
      @close="selectedBook = undefined"
    >
      <div class="stack">
        <Cover :book="selectedBook" />
        <h3>
          <span class="tag 未开放">{{
            categoryLabel(selectedBook.category)
          }}</span>
          ¥{{ selectedBook.price }} · {{ selectedBook.grade }} · 在售
        </h3>
        <p v-if="selectedBook.category === 'book'">
          {{
            [selectedBook.author, selectedBook.subject]
              .filter(Boolean)
              .join(" · ")
          }}
        </p>
        <div>{{ selectedBook.description }}</div>
        <p>联系方式　{{ selectedBook.contact }}</p>
        <div class="detail-cta-row">
          <button
            v-if="!selectedBook.mine"
            class="btn primary flex-1"
            type="button"
            @click="chatWithSeller(selectedBook.id)"
          >
            <MessageSquare />在线聊聊
          </button>
          <button
            class="btn flex-1"
            :class="{ primary: selectedBook.mine }"
            type="button"
            @click="copyContact(selectedBook.contact)"
          >
            <Copy />复制联系方式
          </button>
        </div>
      </div>
    </Modal>
  </div>
</template>
