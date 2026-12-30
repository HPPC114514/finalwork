<script setup lang="ts">
import { onMounted, ref } from "vue";
import {
  Shield,
  LogOut,
  Plus,
  Trash2,
  Pencil,
  RefreshCw,
} from "@lucide/vue";
import Modal from "../components/Modal.vue";
import { useAdmin, type AdminTab } from "../viewmodels/admin";

const admin = useAdmin();
const secretInput = ref("");

const tabs: { key: AdminTab; label: string }[] = [
  { key: "overview", label: "概览与配置" },
  { key: "books", label: "二手书管理" },
  { key: "rooms", label: "自习室管理" },
  { key: "users", label: "用户管理" },
];

const statusLabel: Record<string, string> = {
  on_sale: "在售",
  sold: "已售",
  off_shelf: "已下架",
};

async function handleLogin() {
  const ok = await admin.login(secretInput.value);
  if (ok) secretInput.value = "";
}

onMounted(() => {
  void admin.checkAuth();
});
</script>

<template>
  <section v-if="admin.checking.value" class="empty" role="status">
    正在检查管理员会话…
  </section>

  <section v-else-if="!admin.configured.value" class="panel admin-auth">
    <div class="admin-auth-head">
      <Shield />
      <h2>尚未配置管理员密钥</h2>
    </div>
    <p>
      请在 Cloudflare 控制台的 <strong>Workers &amp; Pages → Settings → Variables and secrets</strong> 中添加运行时 Secret
      <code>ADMIN_SECRET</code>（本地开发可写入 <code>.dev.vars</code>），部署后再访问此页面。
    </p>
    <button class="btn" @click="admin.checkAuth"><RefreshCw />重新检查</button>
  </section>

  <form
    v-else-if="!admin.authenticated.value"
    class="panel admin-auth stack"
    @submit.prevent="handleLogin"
  >
    <div class="admin-auth-head">
      <Shield />
      <h2>管理员登录</h2>
    </div>
    <p>请输入后端配置的 <code>ADMIN_SECRET</code> 密钥进入管理后台。</p>
    <label>
      管理员密钥
      <input
        v-model="secretInput"
        type="password"
        required
        maxlength="256"
        autocomplete="current-password"
        placeholder="输入 ADMIN_SECRET"
      />
    </label>
    <em v-if="admin.loginError.value">{{ admin.loginError.value }}</em>
    <button class="btn primary" :disabled="admin.busy.value">登录后台</button>
  </form>

  <section v-else class="stack admin-wrap">
    <div class="admin-bar">
      <div class="switch admin-tabs" role="tablist" aria-label="管理后台栏目">
        <button
          v-for="item in tabs"
          :key="item.key"
          role="tab"
          :aria-selected="admin.tab.value === item.key"
          :class="{ on: admin.tab.value === item.key }"
          @click="admin.tab.value = item.key"
        >
          {{ item.label }}
        </button>
      </div>
      <button class="btn" :disabled="admin.busy.value" @click="admin.logout">
        <LogOut />退出后台
      </button>
    </div>

    <template v-if="admin.tab.value === 'overview' && admin.overview.value">
      <div class="admin-stats">
        <div class="panel admin-stat">
          <small>注册用户</small>
          <strong>{{ admin.overview.value.stats.users }}</strong>
        </div>
        <div class="panel admin-stat">
          <small>课程总数</small>
          <strong>{{ admin.overview.value.stats.courses }}</strong>
        </div>
        <div class="panel admin-stat">
          <small>二手书（在售 / 已售 / 下架）</small>
          <strong
            >{{ admin.overview.value.stats.booksOnSale }} /
            {{ admin.overview.value.stats.booksSold }} /
            {{ admin.overview.value.stats.booksOffShelf }}</strong
          >
        </div>
        <div class="panel admin-stat">
          <small>教学楼 / 教室</small>
          <strong
            >{{ admin.overview.value.stats.buildings }} /
            {{ admin.overview.value.stats.classrooms }}</strong
          >
        </div>
      </div>

      <div class="panel admin-card stack">
        <div class="admin-card-head">
          <h3>学期与作息配置（KV）</h3>
          <span class="tag" :class="admin.overview.value.configCustomized ? '空闲' : '未开放'">
            {{ admin.overview.value.configCustomized ? "自定义配置" : "默认配置" }}
          </span>
        </div>
        <label class="admin-week">
          全局当前周次（1～20）
          <input
            v-model.number="admin.configWeek.value"
            type="number"
            min="1"
            max="20"
          />
        </label>
        <div class="admin-sections">
          <div
            v-for="(s, idx) in admin.configSections.value"
            :key="idx"
            class="admin-section-row"
          >
            <span>第 {{ idx + 1 }} 节</span>
            <input v-model="s.start" type="text" placeholder="08:00" maxlength="5" />
            <span>至</span>
            <input v-model="s.end" type="text" placeholder="08:45" maxlength="5" />
            <button
              type="button"
              class="btn"
              aria-label="删除节次"
              @click="admin.removeSection(idx)"
            >
              <Trash2 />
            </button>
          </div>
        </div>
        <div class="admin-actions">
          <button type="button" class="btn" @click="admin.addSection">
            <Plus />添加节次
          </button>
          <button
            type="button"
            class="btn primary"
            :disabled="admin.busy.value"
            @click="admin.submitConfig"
          >
            保存配置
          </button>
          <button
            type="button"
            class="btn"
            :disabled="admin.busy.value || !admin.overview.value.configCustomized"
            @click="admin.restoreDefaultConfig"
          >
            恢复默认
          </button>
        </div>
      </div>

      <div class="panel admin-card stack">
        <h3>演示账号维护</h3>
        <p>仅作用于内置演示账号 <code>demo</code>，不影响普通用户与公共教室。</p>
        <div class="admin-actions">
          <button
            type="button"
            class="btn"
            :disabled="admin.busy.value"
            @click="admin.resetDemo('sample')"
          >
            恢复示例数据
          </button>
          <button
            type="button"
            class="btn danger"
            :disabled="admin.busy.value"
            @click="admin.resetDemo('empty')"
          >
            清空演示数据
          </button>
        </div>
      </div>
    </template>

    <template v-else-if="admin.tab.value === 'books'">
      <div class="panel admin-card stack">
        <div class="admin-filter-row">
          <input
            v-model="admin.bookQuery.value"
            type="search"
            placeholder="搜索书名、作者、课程或发布者"
            @keyup.enter="admin.searchBooks"
          />
          <select v-model="admin.bookStatus.value" class="compact" @change="admin.searchBooks">
            <option value="all">全部状态</option>
            <option value="on_sale">在售</option>
            <option value="sold">已售</option>
            <option value="off_shelf">已下架</option>
          </select>
          <button class="btn primary" :disabled="admin.busy.value" @click="admin.searchBooks">
            筛选
          </button>
        </div>
        <small>共 {{ admin.booksTotal.value }} 条书目</small>
        <div v-if="admin.books.value.length === 0" class="empty">暂无匹配书目</div>
        <div v-else class="stack">
          <div v-for="book in admin.books.value" :key="book.id" class="admin-row">
            <div class="admin-row-main">
              <strong>{{ book.title }}</strong>
              <small>
                发布者：{{ book.publisher || "未知" }} / ¥{{ book.price }} /
                {{ book.condition }}
              </small>
            </div>
            <span
              class="tag"
              :class="
                book.status === 'on_sale'
                  ? '空闲'
                  : book.status === 'sold'
                    ? '占用'
                    : '未开放'
              "
            >
              {{ statusLabel[book.status] || book.status }}
            </span>
            <select
              class="compact"
              :value="book.status"
              :disabled="admin.busy.value"
              @change="
                admin.changeBookStatus(
                  book.id,
                  ($event.target as HTMLSelectElement).value as
                    | 'on_sale'
                    | 'sold'
                    | 'off_shelf',
                )
              "
            >
              <option value="on_sale">在售</option>
              <option value="sold">已售</option>
              <option value="off_shelf">已下架</option>
            </select>
            <button
              class="btn danger"
              :disabled="admin.busy.value"
              @click="admin.removeBook(book)"
            >
              <Trash2 />删除
            </button>
          </div>
        </div>
      </div>
    </template>

    <template v-else-if="admin.tab.value === 'rooms'">
      <div class="panel admin-card stack">
        <h3>教学楼管理</h3>
        <div class="admin-filter-row">
          <input
            v-model="admin.newBuildingName.value"
            type="text"
            placeholder="教学楼名称（如 逸夫楼）"
            maxlength="40"
          />
          <input
            v-model.number="admin.newBuildingSort.value"
            type="number"
            min="0"
            max="999"
            placeholder="排序"
            class="admin-sort-input"
          />
          <button class="btn primary" :disabled="admin.busy.value" @click="admin.addBuilding">
            <Plus />添加教学楼
          </button>
        </div>
        <div class="stack">
          <div v-for="b in admin.buildings.value" :key="b.id" class="admin-row">
            <div class="admin-row-main">
              <strong>{{ b.name }}</strong>
              <small>排序 {{ b.sortOrder }} / 教室 {{ b.classroomCount }} 间</small>
            </div>
            <button
              class="btn danger"
              :disabled="admin.busy.value || b.classroomCount > 0"
              @click="admin.removeBuilding(b)"
            >
              <Trash2 />删除
            </button>
          </div>
        </div>
      </div>

      <div class="panel admin-card stack">
        <div class="admin-card-head">
          <h3>教室管理</h3>
          <button class="btn primary" @click="admin.openNewRoom">
            <Plus />添加教室
          </button>
        </div>
        <div class="admin-filter-row">
          <select
            v-model="admin.roomBuildingFilter.value"
            class="compact"
            @change="admin.searchRooms"
          >
            <option value="">全部教学楼</option>
            <option v-for="b in admin.buildings.value" :key="b.id" :value="b.id">
              {{ b.name }}
            </option>
          </select>
          <input
            v-model="admin.roomQuery.value"
            type="search"
            placeholder="搜索教室号"
            @keyup.enter="admin.searchRooms"
          />
          <button class="btn" :disabled="admin.busy.value" @click="admin.searchRooms">
            筛选
          </button>
        </div>
        <div v-if="admin.classrooms.value.length === 0" class="empty">暂无匹配教室</div>
        <div v-else class="stack">
          <div v-for="room in admin.classrooms.value" :key="room.id" class="admin-row">
            <div class="admin-row-main">
              <strong>{{ room.buildingName }} {{ room.roomNumber }}</strong>
              <small>
                {{ room.floor }} 楼 / {{ room.capacity }} 座 / {{ room.openTime }} /
                {{ room.hasSocket ? "有插座" : "无插座" }}
              </small>
            </div>
            <button class="btn" @click="admin.openEditRoom(room)">
              <Pencil />编辑
            </button>
            <button
              class="btn danger"
              :disabled="admin.busy.value"
              @click="admin.removeRoom(room)"
            >
              <Trash2 />删除
            </button>
          </div>
        </div>
      </div>
    </template>

    <template v-else-if="admin.tab.value === 'users'">
      <div class="panel admin-card stack">
        <h3>用户列表（共 {{ admin.users.value.length }} 人）</h3>
        <div class="stack">
          <div v-for="u in admin.users.value" :key="u.id" class="admin-row">
            <div class="admin-row-main">
              <strong>{{ u.username }}</strong>
              <small>
                课程 {{ u.coursesCount }} / 书目 {{ u.booksCount }} /
                {{ u.createdAt.slice(0, 10) }}
              </small>
            </div>
            <span class="tag" :class="u.isDemo ? '占用' : '空闲'">
              {{ u.isDemo ? "演示账号" : "普通用户" }}
            </span>
            <button
              v-if="!u.isDemo"
              class="btn danger"
              :disabled="admin.busy.value"
              @click="admin.removeUser(u)"
            >
              <Trash2 />删除
            </button>
          </div>
        </div>
      </div>
    </template>
  </section>

  <Modal
    v-if="admin.roomDialog.value"
    :title="admin.editingRoomId.value ? '编辑教室' : '添加教室'"
    @close="admin.roomDialog.value = false"
  >
    <form class="fields" @submit.prevent="admin.submitRoom">
      <label>
        所属教学楼
        <select v-model="admin.roomDraft.value.buildingId" required>
          <option v-for="b in admin.buildings.value" :key="b.id" :value="b.id">
            {{ b.name }}
          </option>
        </select>
      </label>
      <label>
        教室号
        <input v-model="admin.roomDraft.value.roomNumber" required maxlength="20" />
      </label>
      <label>
        楼层
        <input v-model.number="admin.roomDraft.value.floor" type="number" min="1" max="30" required />
      </label>
      <label>
        座位数
        <input v-model.number="admin.roomDraft.value.capacity" type="number" min="1" max="1000" required />
      </label>
      <label>
        开放时间
        <input
          v-model="admin.roomDraft.value.openTime"
          required
          placeholder="07:00-22:30"
          maxlength="11"
        />
      </label>
      <label>
        距宿舍（米）
        <input
          v-model.number="admin.roomDraft.value.distanceDorm"
          type="number"
          min="0"
          max="10000"
          required
        />
      </label>
      <label>
        距图书馆（米）
        <input
          v-model.number="admin.roomDraft.value.distanceLibrary"
          type="number"
          min="0"
          max="10000"
          required
        />
      </label>
      <label class="admin-checkbox">
        <input v-model="admin.roomDraft.value.hasSocket" type="checkbox" />
        有电源插座
      </label>
      <em v-if="admin.roomError.value" class="actions">{{ admin.roomError.value }}</em>
      <div class="actions">
        <button type="submit" class="btn primary" :disabled="admin.busy.value">
          保存教室
        </button>
        <button type="button" class="btn" @click="admin.roomDialog.value = false">
          取消
        </button>
      </div>
    </form>
  </Modal>
</template>
