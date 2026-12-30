import { createRouter, createWebHistory } from "vue-router";
import Schedule from "@/views/Schedule.vue";
import Rooms from "@/views/Rooms.vue";
import Books from "@/views/Books.vue";
import Admin from "@/views/Admin.vue";
const routes = [
  { path: "/", name: "课程表", component: Schedule },
  { path: "/rooms", name: "自习室", component: Rooms },
  { path: "/books", name: "二手书", component: Books },
  { path: "/admin", name: "管理后台", component: Admin },
];
export default createRouter({ history: createWebHistory(), routes });
