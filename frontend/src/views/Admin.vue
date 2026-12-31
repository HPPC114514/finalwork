<script setup lang="ts">
import { onMounted, ref } from "vue";
import { Shield, LogOut, Plus, Trash2, Pencil, RefreshCw } from "@lucide/vue";
import Modal from "../components/Modal.vue";
import { categoryLabel, marketCategories } from "../models/data";
import { useAdmin, type AdminTab } from "../viewmodels/admin";

const {
  checking,
  configured,
  authenticated,
  loginError,
  busy,
  tab,
  overview,
  configWeek,
  configSections,
  books,
  booksTotal,
  bookQuery,
  bookCategory,
  bookStatus,
  buildings,
  classrooms,
  roomBuildingFilter,
  roomQuery,
  newBuildingName,
  newBuildingSort,
  users,
  roomDialog,
  editingRoomId,
  roomError,
  roomDraft,
  checkAuth,
  login,
  logout,
  addSection,
  removeSection,
  submitConfig,
  restoreDefaultConfig,
  searchBooks,
  changeBookStatus,
  removeBook,
  addBuilding,
  removeBuilding,
  searchRooms,
  openNewRoom,
  openEditRoom,
  submitRoom,
  removeRoom,
  resetDemo,
  removeUser,
} = useAdmin();

const secretInput = ref("");

const tabs: { key: AdminTab; label: string }[] = [
  { key: "overview", label: "概览与配置" },
  { key: "books", label: "二手市集管理" },
  { key: "rooms", label: "自习室管理" },
  { key: "users", label: "用户管理" },
];

const statusLabel: Record<string, string> = {
  on_sale: "在售",
  sold: "已售",
  off_shelf: "已下架",
};

async function handleLogin() {
  if (await login(secretInput.value)) secretInput.value = "";
}

onMounted(() => void checkAuth());
</script>

<template>
  <section v-if="checking" class="empty" role="status">
    正在检查管理员会话…
  </section>

  <section v-else-if="!configured" class="panel admin-auth">
    <div class="admin-auth-head">
      <Shield />
      <h2>尚未配置管理员密钥</h2>
    </div>
    <p>
      请在 Cloudflare 控制台的
      <strong>Workers &amp; Pages → Settings → Variables and secrets</strong>
      中添加运行时 Secret <code>ADMIN_SECRET</code>（本地开发可写入
      <code>.dev.vars</code>），部署后再访问此页面。
    </p>
    <button class="btn" @click="checkAuth"><RefreshCw />重新检查</button>
  </section>

  <form
    v-else-if="!authenticated"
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
    <em v-if="loginError">{{ loginError }}</em>
    <button class="btn primary" :disabled="busy">登录后台</button>
  </form>

  <section v-else class="stack admin-wrap">
    <div class="admin-bar">
      <div class="switch admin-tabs" role="tablist" aria-label="管理后台栏目">
        <button
          v-for="item in tabs"
          :key="item.key"
          role="tab"
          :aria-selected="tab === item.key"
          :class="{ on: tab === item.key }"
          @click="tab = item.key"
        >
          {{ item.label }}
        </button>
      </div>
      <button class="btn" :disabled="busy" @click="logout">
        <LogOut />退出后台
      </button>
    </div>

    <template v-if="tab === 'overview' && overview">
      <div class="admin-stats">
        <div class="panel admin-stat">
          <small>注册用户</small>
          <strong>{{ overview.stats.users }}</strong>
        </div>
        <div class="panel admin-stat">
          <small>课程总数</small>
          <strong>{{ overview.stats.courses }}</strong>
        </div>
        <div class="panel admin-stat">
          <small>二手市集（在售 / 已售 / 下架）</small>
          <strong>
            {{ overview.stats.booksOnSale }} / {{ overview.stats.booksSold }} /
            {{ overview.stats.booksOffShelf }}
          </strong>
        </div>
        <div class="panel admin-stat">
          <small>教学楼 / 教室</small>
          <strong>
            {{ overview.stats.buildings }} / {{ overview.stats.classrooms }}
          </strong>
        </div>
        <div class="panel admin-stat">
          <small>有效座位预约</small>
          <strong>{{ overview.stats.activeReservations ?? 0 }}</strong>
        </div>
      </div>

      <div class="panel admin-card stack">
        <div class="admin-card-head">
          <h3>学期与作息配置（KV）</h3>
          <span
            class="tag"
            :class="overview.configCustomized ? '空闲' : '未开放'"
          >
            {{ overview.configCustomized ? "自定义配置" : "默认配置" }}
          </span>
        </div>
        <label class="admin-week">
          全局当前周次（1～20）
          <input
            v-model.number="configWeek"
            type="number"
            min="1"
            max="20"
          />
        </label>
        <div class="admin-sections">
          <div
            v-for="(s, idx) in configSections"
            :key="idx"
            class="admin-section-row"
          >
            <span>第 {{ idx + 1 }} 节</span>
            <input
              v-model="s.start"
              type="text"
              placeholder="08:00"
              maxlength="5"
            />
            <span>至</span>
            <input
              v-model="s.end"
              type="text"
              placeholder="08:45"
              maxlength="5"
            />
            <button
              type="button"
              class="btn"
              aria-label="删除节次"
              @click="removeSection(idx)"
            >
              <Trash2 />
            </button>
          </div>
        </div>
        <div class="admin-actions">
          <button type="button" class="btn" @click="addSection">
            <Plus />添加节次
          </button>
          <button
            type="button"
            class="btn primary"
            :disabled="busy"
            @click="submitConfig"
          >
            保存配置
          </button>
          <button
            type="button"
            class="btn"
            :disabled="busy || !overview.configCustomized"
            @click="restoreDefaultConfig"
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
            :disabled="busy"
            @click="resetDemo('sample')"
          >
            恢复示例数据
          </button>
          <button
            type="button"
            class="btn danger"
            :disabled="busy"
            @click="resetDemo('empty')"
          >
            清空演示数据
          </button>
        </div>
      </div>
    </template>

    <template v-else-if="tab === 'books'">
      <div class="panel admin-card stack">
        <div class="admin-filter-row">
          <input
            v-model="bookQuery"
            type="search"
            placeholder="搜索名称、作者、课程或发布者"
            @keyup.enter="searchBooks"
          />
          <select
            v-model="bookCategory"
            class="compact"
            @change="searchBooks"
          >
            <option value="all">全部分类</option>
            <option v-for="c in marketCategories" :key="c.key" :value="c.key">
              {{ c.label }}
            </option>
          </select>
          <select
            v-model="bookStatus"
            class="compact"
            @change="searchBooks"
          >
            <option value="all">全部状态</option>
            <option value="on_sale">在售</option>
            <option value="sold">已售</option>
            <option value="off_shelf">已下架</option>
          </select>
          <button class="btn primary" :disabled="busy" @click="searchBooks">
            筛选
          </button>
        </div>
        <small>共 {{ booksTotal }} 条物品</small>
        <div v-if="books.length === 0" class="empty">暂无匹配物品</div>
        <div v-else class="stack">
          <div v-for="book in books" :key="book.id" class="admin-row">
            <div class="admin-row-main">
              <strong>
                <span class="tag 未开放">{{ categoryLabel(book.category) }}</span>
                {{ book.title }}
              </strong>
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
              :disabled="busy"
              @change="
                changeBookStatus(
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
              :disabled="busy"
              @click="removeBook(book)"
            >
              <Trash2 />删除
            </button>
          </div>
        </div>
      </div>
    </template>

    <template v-else-if="tab === 'rooms'">
      <div class="panel admin-card stack">
        <h3>教学楼管理</h3>
        <div class="admin-filter-row">
          <input
            v-model="newBuildingName"
            type="text"
            placeholder="教学楼名称（如 逸夫楼）"
            maxlength="40"
          />
          <input
            v-model.number="newBuildingSort"
            type="number"
            min="0"
            max="999"
            placeholder="排序"
            class="admin-sort-input"
          />
          <button class="btn primary" :disabled="busy" @click="addBuilding">
            <Plus />添加教学楼
          </button>
        </div>
        <div class="stack">
          <div v-for="b in buildings" :key="b.id" class="admin-row">
            <div class="admin-row-main">
              <strong>{{ b.name }}</strong>
              <small>排序 {{ b.sortOrder }} / 教室 {{ b.classroomCount }} 间</small>
            </div>
            <button
              class="btn danger"
              :disabled="busy || b.classroomCount > 0"
              @click="removeBuilding(b)"
            >
              <Trash2 />删除
            </button>
          </div>
        </div>
      </div>

      <div class="panel admin-card stack">
        <div class="admin-card-head">
          <h3>教室管理</h3>
          <button class="btn primary" @click="openNewRoom">
            <Plus />添加教室
          </button>
        </div>
        <div class="admin-filter-row">
          <select
            v-model="roomBuildingFilter"
            class="compact"
            @change="searchRooms"
          >
            <option value="">全部教学楼</option>
            <option v-for="b in buildings" :key="b.id" :value="b.id">
              {{ b.name }}
            </option>
          </select>
          <input
            v-model="roomQuery"
            type="search"
            placeholder="搜索教室号"
            @keyup.enter="searchRooms"
          />
          <button class="btn" :disabled="busy" @click="searchRooms">
            筛选
          </button>
        </div>
        <div v-if="classrooms.length === 0" class="empty">暂无匹配教室</div>
        <div v-else class="stack">
          <div v-for="room in classrooms" :key="room.id" class="admin-row">
            <div class="admin-row-main">
              <strong>{{ room.buildingName }} {{ room.roomNumber }}</strong>
              <small>
                {{ room.floor }} 楼 / {{ room.capacity }} 座 /
                {{ room.openTime }} /
                {{ room.hasSocket ? "有插座" : "无插座" }}
              </small>
            </div>
            <button class="btn" @click="openEditRoom(room)">
              <Pencil />编辑
            </button>
            <button
              class="btn danger"
              :disabled="busy"
              @click="removeRoom(room)"
            >
              <Trash2 />删除
            </button>
          </div>
        </div>
      </div>
    </template>

    <template v-else-if="tab === 'users'">
      <div class="panel admin-card stack">
        <h3>用户列表（共 {{ users.length }} 人）</h3>
        <div class="stack">
          <div v-for="u in users" :key="u.id" class="admin-row">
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
              :disabled="busy"
              @click="removeUser(u)"
            >
              <Trash2 />删除
            </button>
          </div>
        </div>
      </div>
    </template>
  </section>

  <Modal
    v-if="roomDialog"
    :title="editingRoomId ? '编辑教室' : '添加教室'"
    @close="roomDialog = false"
  >
    <form class="fields" @submit.prevent="submitRoom">
      <label>
        所属教学楼
        <select v-model="roomDraft.buildingId" required>
          <option v-for="b in buildings" :key="b.id" :value="b.id">
            {{ b.name }}
          </option>
        </select>
      </label>
      <label>
        教室号
        <input v-model="roomDraft.roomNumber" required maxlength="20" />
      </label>
      <label>
        楼层
        <input
          v-model.number="roomDraft.floor"
          type="number"
          min="1"
          max="30"
          required
        />
      </label>
      <label>
        座位数
        <input
          v-model.number="roomDraft.capacity"
          type="number"
          min="1"
          max="1000"
          required
        />
      </label>
      <label>
        开放时间
        <input
          v-model="roomDraft.openTime"
          required
          placeholder="07:00-22:30"
          maxlength="11"
        />
      </label>
      <label>
        距宿舍（米）
        <input
          v-model.number="roomDraft.distanceDorm"
          type="number"
          min="0"
          max="10000"
          required
        />
      </label>
      <label>
        距图书馆（米）
        <input
          v-model.number="roomDraft.distanceLibrary"
          type="number"
          min="0"
          max="10000"
          required
        />
      </label>
      <label class="admin-checkbox">
        <input v-model="roomDraft.hasSocket" type="checkbox" />
        有电源插座
      </label>
      <em v-if="roomError" class="actions">{{ roomError }}</em>
      <div class="actions">
        <button type="submit" class="btn primary" :disabled="busy">
          保存教室
        </button>
        <button type="button" class="btn" @click="roomDialog = false">
          取消
        </button>
      </div>
    </form>
  </Modal>
</template>
