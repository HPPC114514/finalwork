import { createRouter, createWebHistory } from "vue-router";
import Schedule from "@/views/Schedule.vue";
import Rooms from "@/views/Rooms.vue";
import Books from "@/views/Books.vue";
import Profile from "@/views/Profile.vue";
import Admin from "@/views/Admin.vue";
const routes = [
  { path: "/", name: "课程表", component: Schedule },
  { path: "/rooms", name: "自习室", component: Rooms },
  { path: "/market", name: "二手市集", component: Books },
  {
    path: "/books",
    redirect: { path: "/market", query: { category: "book" } },
  },
  { path: "/profile", name: "个人主页", component: Profile },
  { path: "/u/:username", name: "用户主页", component: Profile },
  { path: "/admin", name: "管理后台", component: Admin },
];
export default createRouter({ history: createWebHistory(), routes });
