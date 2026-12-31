<script setup lang="ts">
import { ref, watch } from "vue";
import {
  CalendarDays,
  Store,
  School,
  GraduationCap,
  Sun,
  Moon,
  Settings,
  ChevronRight,
  UserRound,
  Download,
  Upload,
  LogOut,
  CalendarRange,
  Shield,
} from "@lucide/vue";
import { request } from "./models/api";
import {
  account,
  avatarUrl,
  displayName,
  user,
  initialize,
  ready,
  failure,
  generation,
  loginTrigger,
  message,
  run,
  data,
  save,
  toast,
  toastSeq,
  backup,
  restore,
  reset,
  now,
} from "./viewmodels/store";
import { useChat } from "./viewmodels/chat";
import Avatar from "./components/Avatar.vue";
import ChatModal from "./components/ChatModal.vue";
import Modal from "./components/Modal.vue";
void initialize();
const { refreshThreads } = useChat();
watch(ready, (isReady) => {
  if (isReady && account.value && !account.value.isDemo) {
    void refreshThreads();
  }
});
watch(loginTrigger, () => {
  accountMenu();
});
const notice = ref<HTMLElement>();
watch(
  [toast, toastSeq],
  ([v]) => {
    const el = notice.value;
    if (!el) return;
    if (v) {
      if (el.matches(":popover-open")) el.hidePopover();
      el.showPopover();
    } else if (el.matches(":popover-open")) {
      el.hidePopover();
    }
  },
  { flush: "post" },
);
const menu = ref(""),
  name = ref(""),
  pass = ref(""),
  error = ref(""),
  busy = ref(false);
async function submit() {
  if (!name.value.trim()) {
    error.value = "请输入用户名";
    return;
  }
  busy.value = true;
  try {
    await request(
      menu.value === "注册" ? "/auth/register" : "/auth/login",
      "POST",
      { username: name.value.trim(), password: pass.value },
    );
    location.reload();
  } catch (e) {
    error.value = message(e);
  } finally {
    busy.value = false;
  }
}
function logout() {
  return run(async () => {
    await request("/auth/logout", "POST");
    location.reload();
  });
}
function accountMenu() {
  menu.value = user.value ? "个人账号" : "登录";
  error.value = "";
}
</script>
<template>
  <main v-if="!ready" role="status">
    {{ failure || "正在加载校园数据…"
    }}<button class="btn" v-if="failure" @click="initialize">重试</button>
  </main>
  <template v-else>
    <aside>
      <div class="brand">
        <i><GraduationCap :size="27" /></i>校园生活通
      </div>
      <nav>
        <RouterLink
          v-for="(path, i) in ['/', '/rooms', '/market', '/profile']"
          :key="path"
          :to="path"
          ><component :is="[CalendarDays, School, Store, UserRound][i]" />{{
            ["课程表", "自习室", "二手市集", "主页"][i]
          }}</RouterLink
        >
      </nav>
      <div class="mt-auto">
        <button class="setting" @click="menu = '设置'"><Settings />设置</button>
        <button class="account" @click="accountMenu">
          <Avatar
            :src="avatarUrl"
            :name="user ? displayName : '演'"
            size="sm"
          /><span class="truncate"
            >{{ user ? displayName : "演示账号"
            }}<small>{{ user ? "@" + user : "登录 / 注册" }}</small></span
          ><ChevronRight class="ml-auto" />
        </button>
      </div>
    </aside>
    <main>
      <header>
        <h1>{{ $route.name }}</h1>
        <span class="date"
          ><CalendarRange />{{
            now.toLocaleDateString("zh-CN", {
              year: "numeric",
              month: "long",
              day: "numeric",
              weekday: "long",
            })
          }}</span
        >
        <button
          class="icon"
          aria-label="切换主题"
          @click="
            save(
              { dark: !data.dark },
              data.dark ? '已切换至浅色' : '已切换至深色',
            )
          "
        >
          <Sun v-if="data.dark" /><Moon v-else />
        </button>
        <button class="icon mobile" aria-label="设置" @click="menu = '设置'">
          <Settings /></button
        ><button class="icon mobile" aria-label="账号" @click="accountMenu">
          <UserRound />
        </button>
      </header>
      <RouterView v-slot="{ Component }"
        ><KeepAlive :key="generation"><component :is="Component" /></KeepAlive
      ></RouterView>
    </main>
    <Modal v-if="menu" :title="menu" @close="menu = ''">
      <div v-if="menu === '设置'" class="stack">
        <h3>个人数据 · {{ user || "演示账号" }}</h3>
        <p>仅处理当前账号的课程、书目、收藏与偏好。教室数据不受影响。</p>
        <button class="btn" @click="backup"><Download />导出备份</button>
        <label class="btn cursor-pointer"
          ><Upload />导入备份<input
            hidden
            type="file"
            accept=".json"
            @change="restore($event.target as HTMLInputElement)"
        /></label>
        <button class="btn" @click="reset(false)">恢复示例数据</button
        ><button class="btn danger" @click="reset(true)">清空个人数据</button>
        <RouterLink class="btn" to="/admin" @click="menu = ''"
          ><Shield />管理后台</RouterLink
        >
      </div>
      <div v-else-if="user" class="stack">
        <div class="flex items-center gap-3">
          <Avatar :src="avatarUrl" :name="displayName" size="sm" />
          <div class="min-w-0">
            <h3 class="truncate">{{ account?.displayName || user }}</h3>
            <small class="truncate">@{{ user }}</small>
          </div>
        </div>
        <RouterLink class="btn primary" to="/profile" @click="menu = ''"
          ><UserRound />进入个人主页</RouterLink
        >
        <button class="btn" @click="logout"><LogOut />退出登录</button>
      </div>
      <form v-else @submit.prevent="submit" class="stack">
        <p>
          演示账号由访客共享。注册用户名为 3～32 位字母、数字、下划线或短横线。
        </p>
        <label
          >用户名<input
            v-model="name"
            required
            maxlength="32"
            autocomplete="username"
        /></label>
        <label
          >密码<input
            type="password"
            v-model="pass"
            required
            minlength="8"
            maxlength="128"
            placeholder="至少 8 位"
        /></label>
        <em>{{ error }}</em><button class="btn primary" :disabled="busy">
          {{ menu }}
        </button>
        <button
          type="button"
          @click="
            menu = menu === '登录' ? '注册' : '登录';
            error = '';
          "
        >
          {{ menu === "登录" ? "创建新账号" : "已有账号，去登录" }}
        </button>
      </form></Modal
    >
  </template>
  <ChatModal />
  <Teleport :to="'body'"
    ><div popover="manual" ref="notice" class="toast" role="status">
      {{ toast }}
    </div></Teleport
  >
</template>
