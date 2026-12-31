import {
  rules,
  type Course,
  type Book,
  type MarketCategory,
  type ProfileDraft,
} from "./data";

import { request } from "./http";
export { request, pages } from "./http";

export type Account = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  isDemo: boolean;
};
export type Config = {
  currentWeek: number;
  sections: { start: string; end: string }[];
};
export type Preferences = {
  theme: string;
  currentWeek: number | null;
  booksView: string;
  classroomView: string;
};
const parity = ["every", "odd", "even"];
export function courseBody(c: Course) {
  return {
    name: c.name,
    teacher: c.teacher || null,
    location: c.place || null,
    weekday: c.day,
    startSection: c.start,
    endSection: c.stop,
    startWeek: c.from,
    endWeek: c.to,
    parity: parity[rules.indexOf(c.rule)],
  };
}
export type CourseDTO = ReturnType<typeof courseBody> & { id: string };
export function readCourse(c: CourseDTO): Course {
  return {
    id: c.id,
    name: c.name,
    teacher: c.teacher ?? "",
    place: c.location ?? "",
    day: c.weekday,
    start: c.startSection,
    stop: c.endSection,
    from: c.startWeek,
    to: c.endWeek,
    rule: rules[parity.indexOf(c.parity)],
  };
}
export function bookBody(b: Book) {
  const isBook = b.category === "book";
  return {
    category: b.category,
    title: b.name,
    author: isBook ? b.author || null : null,
    courseName: isBook ? b.subject || null : null,
    price: b.price,
    condition: b.grade,
    contact: b.contact,
    description: b.description || null,
    coverKey: b.cover ? b.coverKey : null,
  };
}
export type BookDTO = Omit<ReturnType<typeof bookBody>, "category"> & {
  id: string;
  category?: MarketCategory | string | null;
  publisher: string | null;
  publisherName?: string | null;
  publisherAvatarUrl?: string | null;
  coverUrl: string | null;
  status: string;
  favorited: boolean;
};
export function readBook(b: BookDTO, username: string): Book {
  const category = (
    ["book", "digital", "daily", "sports", "other"].includes(b.category || "")
      ? b.category
      : "book"
  ) as MarketCategory;
  return {
    id: b.id,
    category,
    name: b.title,
    author: b.author ?? "",
    subject: b.courseName ?? "",
    price: b.price,
    grade: b.condition,
    contact: b.contact,
    description: b.description ?? "",
    cover: b.coverUrl ?? "",
    coverKey: b.coverKey,
    sold: b.status === "sold",
    hidden: b.status === "off_shelf",
    mine: b.publisher === username,
    favorite: b.favorited,
    publisher: b.publisher ?? undefined,
    publisherName: b.publisherName ?? b.publisher ?? undefined,
    publisherAvatar: b.publisherAvatarUrl ?? undefined,
  };
}

export type ChatThreadDTO = {
  id: string;
  itemId: string;
  itemTitle: string;
  itemCategory: MarketCategory;
  itemPrice: number;
  itemStatus: string;
  itemCoverUrl: string | null;
  role: "buyer" | "seller";
  peerUsername: string;
  peerDisplayName: string;
  peerAvatarUrl: string | null;
  lastMessage: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
  createdAt: string;
};

export type ChatMessageDTO = {
  id: string;
  senderUsername: string;
  senderDisplayName: string;
  senderAvatarUrl: string | null;
  content: string;
  createdAt: string;
};

export function fetchChatThreads() {
  return request<{
    authenticated: boolean;
    items: ChatThreadDTO[];
    unreadTotal: number;
  }>("/chat/threads");
}

export function openChatThread(itemId: string) {
  return request<ChatThreadDTO>("/chat/threads", "POST", { itemId });
}

export function markThreadRead(threadId: string) {
  return request<{ ok: boolean }>(
    "/chat/threads/" + encodeURIComponent(threadId) + "/read",
    "POST",
  );
}

export type ProfileDTO = {
  username: string;
  displayName: string | null;
  bio: string | null;
  avatarKey?: string | null;
  avatarUrl: string | null;
  readmeMd: string | null;
  isDemo: boolean;
  isOwner: boolean;
  createdAt: string;
  updatedAt: string | null;
  stats: { onSaleBooks: number; soldBooks: number };
  books: BookDTO[];
};

export function profileBody(draft: ProfileDraft) {
  return {
    displayName: draft.displayName.trim() || null,
    bio: draft.bio.trim() || null,
    avatarKey: draft.avatar ? draft.avatarKey : null,
    readmeMd: draft.readmeMd.trim() ? draft.readmeMd : null,
  };
}
export function favorite(
  targetType: "classroom" | "book",
  targetId: string,
  remove: boolean,
) {
  const params = { targetType, targetId };
  return remove
    ? request("/favorites?" + new URLSearchParams(params), "DELETE")
    : request("/favorites", "POST", params);
}
export async function courses() {
  return (await request<CourseDTO[]>("/courses")).map(readCourse);
}

export type ReservationDisplayStatus =
  | "pending"
  | "checked_in"
  | "completed"
  | "cancelled"
  | "expired";

export type SeatReservationDTO = {
  id: string;
  classroomId: string;
  buildingName: string;
  roomNumber: string;
  floor: number;
  reserveDate: string;
  weekday: number;
  startSection: number;
  endSection: number;
  slotStart: string;
  slotEnd: string;
  seatNo: number;
  status: string;
  displayStatus: ReservationDisplayStatus;
  startAt: string;
  endAt: string;
  checkinOpenAt: string;
  checkinDeadlineAt: string;
  checkedInAt: string | null;
  cancelledAt: string | null;
  releasedAt: string | null;
  createdAt: string;
  canCheckIn: boolean;
  canCancel: boolean;
};

export type ClassroomSeatsDTO = {
  classroom: {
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
  };
  date: string;
  weekday: number;
  startSection: number;
  endSection: number;
  slotStart: string;
  slotEnd: string;
  status: "free" | "occupied" | "closed";
  ended: boolean;
  capacity: number;
  occupiedSeats: number[];
  availableSeats: number;
  mySeatNo: number | null;
  myReservation: SeatReservationDTO | null;
  mySlotConflict: boolean;
  isDemo: boolean;
  canReserve: boolean;
};

export function fetchClassroomSeats(
  classroomId: string,
  date: string,
  startSection: number,
  endSection: number,
) {
  const qs = new URLSearchParams({
    date,
    startSection: String(startSection),
    endSection: String(endSection),
  });
  return request<ClassroomSeatsDTO>(
    "/classrooms/" + encodeURIComponent(classroomId) + "/seats?" + qs,
  );
}

export function fetchReservations() {
  return request<{ authenticated: boolean; items: SeatReservationDTO[] }>(
    "/reservations",
  );
}

export function createReservation(payload: {
  classroomId: string;
  date: string;
  startSection: number;
  endSection: number;
  seatNo: number;
}) {
  return request<SeatReservationDTO>("/reservations", "POST", payload);
}

export function checkinReservation(id: string) {
  return request<SeatReservationDTO>(
    "/reservations/" + encodeURIComponent(id) + "/checkin",
    "POST",
  );
}

export function cancelReservation(id: string) {
  return request<{ id: string; cancelled: boolean }>(
    "/reservations/" + encodeURIComponent(id),
    "DELETE",
  );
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
    activeReservations?: number;
  };
  config: Config;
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

export type AdminClassroomInput = Omit<AdminClassroom, "id" | "buildingName">;

export interface AdminUser {
  id: string;
  username: string;
  isDemo: boolean;
  createdAt: string;
  coursesCount: number;
  booksCount: number;
}
