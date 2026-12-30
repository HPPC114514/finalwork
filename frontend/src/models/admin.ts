import { request } from "./http";
import type { BookDTO } from "./api";

export interface AdminAuthState {
  configured: boolean;
  authenticated: boolean;
}

export interface AdminSection {
  section?: number;
  start: string;
  end: string;
}

export interface AdminSemesterConfig {
  currentWeek: number;
  sections: AdminSection[];
}

export interface AdminOverview {
  stats: {
    users: number;
    courses: number;
    books: number;
    booksOnSale: number;
    booksSold: number;
    booksOffShelf: number;
    buildings: number;
    classrooms: number;
    occupancy: number;
  };
  config: AdminSemesterConfig;
  configCustomized: boolean;
}

export interface AdminBuilding {
  id: string;
  name: string;
  sortOrder: number;
  classroomCount: number;
}

export interface AdminClassroom {
  id: string;
  buildingId: string;
  buildingName: string;
  floor: number;
  roomNumber: string;
  capacity: number;
  openTime: string;
  hasSocket: boolean;
  distanceDorm: number;
  distanceLibrary: number;
}

export interface AdminClassroomInput {
  buildingId: string;
  floor: number;
  roomNumber: string;
  capacity: number;
  openTime: string;
  hasSocket: boolean;
  distanceDorm: number;
  distanceLibrary: number;
}

export interface AdminUser {
  id: string;
  username: string;
  isDemo: boolean;
  createdAt: string;
  coursesCount: number;
  booksCount: number;
}

export interface AdminBookPage {
  items: BookDTO[];
  total: number;
  page: number;
  pageSize: number;
}

export function fetchAdminMe() {
  return request<AdminAuthState>("/admin/me");
}

export function adminLogin(secret: string) {
  return request<{ authenticated: boolean }>("/admin/login", "POST", { secret });
}

export function adminLogout() {
  return request<{ loggedOut: boolean }>("/admin/logout", "POST");
}

export function fetchAdminOverview() {
  return request<AdminOverview>("/admin/overview");
}

export function saveAdminConfig(config: AdminSemesterConfig) {
  return request<{ config: AdminSemesterConfig; configCustomized: boolean }>(
    "/admin/config",
    "PUT",
    config,
  );
}

export function resetAdminConfig() {
  return request<{ config: AdminSemesterConfig; configCustomized: boolean }>(
    "/admin/config",
    "DELETE",
  );
}

export function fetchAdminBooks(params: {
  q?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}) {
  const search = new URLSearchParams();
  if (params.q?.trim()) search.set("q", params.q.trim());
  if (params.status) search.set("status", params.status);
  search.set("page", String(params.page ?? 1));
  search.set("pageSize", String(params.pageSize ?? 50));
  return request<AdminBookPage>("/admin/books?" + search.toString());
}

export function updateAdminBookStatus(
  id: string,
  status: "on_sale" | "sold" | "off_shelf",
) {
  return request<BookDTO>(`/admin/books/${encodeURIComponent(id)}/status`, "PATCH", {
    status,
  });
}

export function deleteAdminBook(id: string) {
  return request<{ id: string; deleted: boolean }>(
    `/admin/books/${encodeURIComponent(id)}`,
    "DELETE",
  );
}

export function fetchAdminBuildings() {
  return request<AdminBuilding[]>("/admin/buildings");
}

export function createAdminBuilding(name: string, sortOrder: number) {
  return request<AdminBuilding>("/admin/buildings", "POST", { name, sortOrder });
}

export function deleteAdminBuilding(id: string) {
  return request<{ id: string; deleted: boolean }>(
    `/admin/buildings/${encodeURIComponent(id)}`,
    "DELETE",
  );
}

export function fetchAdminClassrooms(params: { buildingId?: string; q?: string }) {
  const search = new URLSearchParams();
  if (params.buildingId) search.set("buildingId", params.buildingId);
  if (params.q?.trim()) search.set("q", params.q.trim());
  const query = search.toString();
  return request<AdminClassroom[]>("/admin/classrooms" + (query ? `?${query}` : ""));
}

export function createAdminClassroom(input: AdminClassroomInput) {
  return request<AdminClassroom>("/admin/classrooms", "POST", input);
}

export function updateAdminClassroom(id: string, input: AdminClassroomInput) {
  return request<AdminClassroom>(
    `/admin/classrooms/${encodeURIComponent(id)}`,
    "PUT",
    input,
  );
}

export function deleteAdminClassroom(id: string) {
  return request<{ id: string; deleted: boolean }>(
    `/admin/classrooms/${encodeURIComponent(id)}`,
    "DELETE",
  );
}

export function fetchAdminUsers() {
  return request<AdminUser[]>("/admin/users");
}

export function resetAdminDemo(mode: "sample" | "empty") {
  return request<{
    mode: string;
    removed: { courses: number; books: number; favorites: number };
    seeded: { courses: number; books: number };
  }>("/admin/demo/reset", "POST", { mode });
}

export function deleteAdminUser(id: string) {
  return request<{ id: string; deleted: boolean }>(
    `/admin/users/${encodeURIComponent(id)}`,
    "DELETE",
  );
}
