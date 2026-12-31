<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from "vue";
import { ArrowLeft, MessageSquare, Send, X } from "@lucide/vue";
import Avatar from "./Avatar.vue";
import { categoryLabel } from "../models/data";
import { useChat } from "../viewmodels/chat";
import { account } from "../viewmodels/store";

const {
  open,
  loading,
  threads,
  activeId,
  activeThread,
  messages,
  connStatus,
  draftText,
  chatError,
  mobileView,
  selectThread,
  sendMessage,
  closeChat,
} = useChat();

const dialog = ref<HTMLDialogElement>();
const scroller = ref<HTMLElement>();

onMounted(() => {
  if (open.value) dialog.value?.showModal();
});

watch(
  open,
  async (val) => {
    const el = dialog.value;
    if (!el) return;
    if (val && !el.open) {
      el.showModal();
      await nextTick();
      scrollToBottom();
    } else if (!val && el.open) {
      el.close();
    }
  },
  { flush: "post" },
);

watch(
  () => messages.value.length,
  async () => {
    await nextTick();
    scrollToBottom();
  },
);

function scrollToBottom() {
  if (scroller.value) scroller.value.scrollTop = scroller.value.scrollHeight;
}

function formatTime(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" });
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    sendMessage();
  }
}

const statusText: Record<string, string> = {
  idle: "未连接",
  connecting: "连接中…",
  open: "实时在线",
  reconnecting: "重连中…",
};
</script>

<template>
  <dialog
    v-if="open"
    ref="dialog"
    class="chat-dialog"
    aria-label="我的消息"
    @cancel.prevent="closeChat"
  >
    <div class="chat-shell" :class="mobileView === 'room' ? 'show-room' : 'show-list'">
      <aside class="chat-sidebar">
        <div class="chat-head">
          <h2>我的消息</h2>
          <button
            type="button"
            class="chat-close-mobile"
            aria-label="关闭消息"
            @click="closeChat"
          >
            <X />
          </button>
        </div>

        <div v-if="loading && !threads.length" class="chat-empty">
          正在加载会话…
        </div>
        <div v-else-if="!threads.length" class="chat-empty">
          <MessageSquare />
          <p>暂无私聊会话</p>
          <small>在商品详情或卖家主页点击「在线聊聊」即可发起实时对话</small>
        </div>
        <ul v-else class="chat-thread-list" role="list">
          <li v-for="t in threads" :key="t.id">
            <button
              type="button"
              class="chat-thread-item"
              :class="{ active: activeId === t.id }"
              @click="selectThread(t.id)"
            >
              <Avatar
                :src="t.peerAvatarUrl"
                :name="t.peerDisplayName"
                size="sm"
              />
              <div class="chat-thread-main">
                <div class="chat-thread-top">
                  <strong class="truncate">{{ t.peerDisplayName }}</strong>
                  <small>{{ formatTime(t.lastMessageAt || t.createdAt) }}</small>
                </div>
                <small class="truncate chat-thread-item-title">
                  [{{ categoryLabel(t.itemCategory) }}] {{ t.itemTitle }} · ¥{{ t.itemPrice }}
                </small>
                <div class="chat-thread-bottom">
                  <span class="truncate">{{ t.lastMessage || "点击开始沟通" }}</span>
                  <b v-if="t.unreadCount > 0" class="unread-badge">{{
                    t.unreadCount > 99 ? "99+" : t.unreadCount
                  }}</b>
                </div>
              </div>
            </button>
          </li>
        </ul>
      </aside>

      <section class="chat-room">
        <div class="chat-head">
          <button
            type="button"
            class="chat-back"
            aria-label="返回会话列表"
            @click="mobileView = 'list'"
          >
            <ArrowLeft />
          </button>
          <RouterLink
            v-if="activeThread"
            class="chat-peer-link"
            :to="'/u/' + encodeURIComponent(activeThread.peerUsername)"
            @click="closeChat"
          >
            <Avatar
              :src="activeThread.peerAvatarUrl"
              :name="activeThread.peerDisplayName"
              size="xs"
            />
            <span class="truncate">
              <strong>{{ activeThread.peerDisplayName }}</strong>
              <small>@{{ activeThread.peerUsername }}</small>
            </span>
          </RouterLink>
          <h2 v-else>选择会话</h2>
          <span
            v-if="activeThread"
            class="chat-conn"
            :class="connStatus"
          >
            {{ statusText[connStatus] }}
          </span>
          <button type="button" aria-label="关闭消息" @click="closeChat">
            <X />
          </button>
        </div>

        <template v-if="activeThread">
          <div class="chat-item-banner">
            <span class="tag 未开放">{{ categoryLabel(activeThread.itemCategory) }}</span>
            <strong class="truncate">{{ activeThread.itemTitle }}</strong>
            <span class="chat-item-price">¥{{ activeThread.itemPrice }}</span>
            <small class="tag" :class="activeThread.itemStatus === 'on_sale' ? '空闲' : '未开放'">
              {{ activeThread.itemStatus === "on_sale" ? "在售" : activeThread.itemStatus === "sold" ? "已售" : "已下架" }}
            </small>
          </div>

          <div
            ref="scroller"
            class="chat-messages"
            role="log"
            aria-live="polite"
          >
            <div v-if="!messages.length" class="chat-empty">
              <p>打个招呼，聊聊成色或校内面交地点吧</p>
            </div>
            <div
              v-for="m in messages"
              :key="m.id"
              class="chat-msg"
              :class="{ mine: m.senderUsername === account?.username }"
            >
              <RouterLink
                class="chat-msg-avatar"
                :to="'/u/' + encodeURIComponent(m.senderUsername)"
                @click="closeChat"
                :aria-label="m.senderDisplayName + ' 的主页'"
              >
                <Avatar
                  :src="m.senderAvatarUrl"
                  :name="m.senderDisplayName"
                  size="xs"
                />
              </RouterLink>
              <div class="chat-bubble-wrap">
                <div class="chat-bubble">{{ m.content }}</div>
                <small>{{ formatTime(m.createdAt) }}</small>
              </div>
            </div>
          </div>

          <form class="chat-composer" @submit.prevent="sendMessage">
            <em v-if="chatError" class="chat-error">{{ chatError }}</em>
            <div class="chat-input-row">
              <textarea
                v-model="draftText"
                maxlength="500"
                placeholder="输入消息，按 Enter 发送…"
                @keydown="onKeydown"
              />
              <button
                type="submit"
                class="btn primary"
                :disabled="connStatus !== 'open' || !draftText.trim()"
                aria-label="发送消息"
              >
                <Send />发送
              </button>
            </div>
          </form>
        </template>

        <div v-else class="chat-empty flex-1">
          <MessageSquare />
          <p>请从左侧选择一个会话开始聊天</p>
        </div>
      </section>
    </div>
  </dialog>
</template>
