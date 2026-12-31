import { computed, ref } from "vue";
import PartySocket from "partysocket";
import {
  fetchChatThreads,
  markThreadRead,
  openChatThread,
  type ChatMessageDTO,
  type ChatThreadDTO,
} from "../models/api";
import { account, message, notify, requestLogin } from "./store";

const open = ref(false);
const loading = ref(false);
const threads = ref<ChatThreadDTO[]>([]);
const unreadTotal = ref(0);
const activeId = ref<string | null>(null);
const messages = ref<ChatMessageDTO[]>([]);
const connStatus = ref<"idle" | "connecting" | "open" | "reconnecting">("idle");
const draftText = ref("");
const chatError = ref("");
const mobileView = ref<"list" | "room">("list");

let socket: PartySocket | null = null;
let socketThreadId: string | null = null;

function recalcUnread() {
  unreadTotal.value = threads.value.reduce((sum, t) => sum + t.unreadCount, 0);
}

function disconnect() {
  if (socket) {
    socket.close();
    socket = null;
  }
  socketThreadId = null;
  connStatus.value = "idle";
}

function connect(threadId: string) {
  if (socket && socketThreadId === threadId) return;
  disconnect();
  messages.value = [];
  chatError.value = "";
  connStatus.value = "connecting";
  socketThreadId = threadId;

  const ws = new PartySocket({
    host: location.host,
    prefix: "api/parties",
    party: "chat-room",
    room: threadId,
  });

  ws.addEventListener("open", () => {
    if (socket !== ws) return;
    connStatus.value = "open";
    chatError.value = "";
    ws.send(JSON.stringify({ type: "read" }));
  });

  ws.addEventListener("message", (event) => {
    if (socket !== ws || typeof event.data !== "string") return;
    let payload: {
      type?: string;
      messages?: ChatMessageDTO[];
      message?: ChatMessageDTO | string;
    };
    try {
      payload = JSON.parse(event.data);
    } catch {
      return;
    }

    if (payload.type === "history" && Array.isArray(payload.messages)) {
      messages.value = payload.messages;
      return;
    }
    if (
      payload.type === "message" &&
      payload.message &&
      typeof payload.message === "object"
    ) {
      const incoming = payload.message as ChatMessageDTO;
      if (!messages.value.some((m) => m.id === incoming.id)) {
        messages.value.push(incoming);
      }
      const target = threads.value.find((t) => t.id === threadId);
      if (target) {
        target.lastMessage =
          incoming.content.length > 120
            ? incoming.content.slice(0, 120) + "…"
            : incoming.content;
        target.lastMessageAt = incoming.createdAt;
        target.unreadCount = 0;
        recalcUnread();
      }
      return;
    }
    if (payload.type === "error" && typeof payload.message === "string") {
      chatError.value = payload.message;
      notify(payload.message);
    }
  });

  ws.addEventListener("close", () => {
    if (socket !== ws) return;
    if (open.value && activeId.value === threadId) {
      connStatus.value = "reconnecting";
    } else {
      connStatus.value = "idle";
    }
  });

  socket = ws;
}

async function refreshThreads() {
  if (!account.value || account.value.isDemo) {
    threads.value = [];
    unreadTotal.value = 0;
    return;
  }
  loading.value = true;
  try {
    const res = await fetchChatThreads();
    threads.value = res.items;
    unreadTotal.value = res.unreadTotal;
  } catch (e) {
    notify(message(e));
  } finally {
    loading.value = false;
  }
}

async function selectThread(threadId: string) {
  activeId.value = threadId;
  mobileView.value = "room";
  const target = threads.value.find((t) => t.id === threadId);
  if (target && target.unreadCount > 0) {
    target.unreadCount = 0;
    recalcUnread();
    void markThreadRead(threadId).catch(() => {});
  }
  connect(threadId);
}

async function openInbox() {
  if (!account.value || account.value.isDemo) {
    requestLogin("请先登录个人账号后查看消息");
    return;
  }
  open.value = true;
  chatError.value = "";
  mobileView.value = "list";
  await refreshThreads();
  if (activeId.value && threads.value.some((t) => t.id === activeId.value)) {
    connect(activeId.value);
  } else if (threads.value.length > 0 && window.innerWidth > 720) {
    void selectThread(threads.value[0].id);
  }
}

async function startChatForItem(itemId: string) {
  if (!account.value || account.value.isDemo) {
    requestLogin("请先登录个人账号后使用在线私聊");
    return;
  }
  try {
    const thread = await openChatThread(itemId);
    const idx = threads.value.findIndex((t) => t.id === thread.id);
    if (idx >= 0) threads.value.splice(idx, 1, thread);
    else threads.value.unshift(thread);
    recalcUnread();
    open.value = true;
    await selectThread(thread.id);
  } catch (e) {
    notify(message(e));
  }
}

function sendMessage() {
  const content = draftText.value.trim();
  if (!content) {
    chatError.value = "请输入消息内容";
    return;
  }
  if (content.length > 500) {
    chatError.value = "单条消息最多 500 字";
    return;
  }
  if (!socket || connStatus.value !== "open") {
    chatError.value = "连接未就绪，正在重连…";
    return;
  }
  chatError.value = "";
  socket.send(JSON.stringify({ type: "send", content }));
  draftText.value = "";
}

function closeChat() {
  open.value = false;
  disconnect();
  void refreshThreads();
}

const activeThread = computed(() =>
  threads.value.find((t) => t.id === activeId.value),
);

export function useChat() {
  return {
    open,
    loading,
    threads,
    unreadTotal,
    activeId,
    activeThread,
    messages,
    connStatus,
    draftText,
    chatError,
    mobileView,
    refreshThreads,
    openInbox,
    startChatForItem,
    selectThread,
    sendMessage,
    closeChat,
  };
}
