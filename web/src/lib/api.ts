// Типы повторяют ответы Go API (api/internal/catalog).

/** hidden: своя страница есть, но в шапке и фильтрах темы нет. */
export type Category = { slug: string; name: string; color: string; hidden: boolean };
export type Status = "upcoming" | "running" | "recorded";
export type Price = { amount: number; baseAmount: number; discountPercent: number };
export type Cover = { palette: string; motif: string };

export type CourseCard = {
  slug: string;
  kind: "course" | "recording";
  tariffCode: string;
  path: string;
  image: string;
  titleColor: string;
  durationMin: number;
  title: string;
  category: Category;
  status: Status;
  startsAt: string | null;
  lessonsCount: number;
  price: Price;
  cover: Cover;
};

export type Lecturer = {
  id: string;
  name: string;
  title: string;
  bio: string;
  rating: number;
  reviewsCount: number;
  lecturesCount: number;
  photo: string;
  color: string;
  likes: number;
  video: string;
};

export type Tariff = {
  code: string;
  name: string;
  features: string[];
  popular: boolean;
  /** Срок доступа в месяцах: -1 навсегда, 0 не задан. */
  period: number;
  price: Price;
};

export type Review = {
  author: string;
  date: string | null;
  stars: number;
  text: string;
  lecture: string;
  featured: boolean;
};

export type CourseDetail = CourseCard & {
  subtitle: string;
  description: string;
  rating: number;
  ratingsCount: number;
  lecturer: Lecturer | null;
  lessons: { title: string; summary: string; durationMin: number }[];
  blocks: { heading: string; text: string }[];
  tariffs: Tariff[];
  reviews: Review[];
  bundle: CourseCard[];
  faq: { question: string; answer: string }[];
  related: CourseCard[];
};

export type Promo = { title: string; subtitle: string; discountPercent: number; tiers: number[] };
export type BeltView = { title: string; category: Category | null; group: string; courses: CourseCard[] };
export type Home = { promo: Promo; belts: BeltView[] };

export const API_URL = process.env.API_URL ?? "http://127.0.0.1:8090";

class ApiError extends Error {
  constructor(
    readonly status: number,
    path: string,
  ) {
    super(`API ${path}: HTTP ${status}`);
  }
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(API_URL + path, { cache: "no-store" });
  if (!res.ok) throw new ApiError(res.status, path);
  return res.json() as Promise<T>;
}

export const getHome = () => get<Home>("/api/v1/home");
export const getPromo = () => get<Promo>("/api/v1/promo");
export const getCatalogBelts = async () => (await get<{ belts: BeltView[] }>("/api/v1/catalog")).belts;

/** null означает, что такой темы нет. */
export async function getCategoryPage(slug: string): Promise<{ category: Category; belts: BeltView[] } | null> {
  try {
    return await get(`/api/v1/categories/${encodeURIComponent(slug)}`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export const getCategories = async () =>
  (await get<{ items: Category[] }>("/api/v1/categories")).items;

export function getCourses(filter: { category?: string; status?: string; q?: string }) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filter)) if (value) params.set(key, value);
  return get<{ items: CourseCard[]; total: number }>(`/api/v1/courses?${params}`);
}

/** null означает, что такого курса нет. */
export async function getCourse(slug: string): Promise<CourseDetail | null> {
  try {
    return await get<CourseDetail>(`/api/v1/courses/${encodeURIComponent(slug)}`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export type User = { id: string; name: string; email: string; phone: string; admin: boolean };

export type Cart = {
  id: string;
  items: { course: CourseCard; tariffCode: string; tariffName: string; price: Price; owned: boolean }[];
  subtotal: number;
  saleDiscount: number;
  promocode: string;
  promoDiscount: number;
  /** Промокод принят, но акция выгоднее. */
  promoIdle: boolean;
  loyaltyPercent: number;
  loyaltyDiscount: number;
  friendDiscount: number;
  bonusSpent: number;
  total: number;
};

export type Order = {
  id: string;
  lines: { courseSlug: string; title: string; tariffName: string; amount: number; previousTariff: string }[];
  total: number;
  bonusSpent: number;
  status: "pending" | "paid" | "refunded";
  createdAt: string;
  paidAt: string | null;
};

export type MyCourse = { course: CourseCard; tariffName: string; completed: number };

export type MyCourseDetail = MyCourse & {
  lecturerName: string;
  lessons: {
    number: number;
    title: string;
    summary: string;
    durationSec: number;
    locked: boolean;
    opensAt: string | null;
    positionSec: number;
    completed: boolean;
  }[];
};

export type LecturerPage = Lecturer & {
  headline: string;
  summary: string;
  quote: string;
  about: string;
  reviews: Review[];
  courses: CourseCard[];
  recordings: CourseCard[];
};

export type ScheduleEvent = {
  id: number;
  startsAt: string;
  type: "webinar" | "live" | "tour";
  title: string;
  category: Category;
  group: string;
  lecturer: string;
  place: string;
  course: string;
  inCourse: boolean;
  filled: boolean;
  rubles: number;
};

export const getLecturers = async () => (await get<{ items: Lecturer[] }>("/api/v1/lecturers")).items;
export const getEvents = async () => (await get<{ items: ScheduleEvent[] }>("/api/v1/events")).items;
export const getRecordingBelts = async () => (await get<{ belts: BeltView[] }>("/api/v1/recordings")).belts;

/** null означает, что такого лектора нет. */
export async function getLecturer(id: string): Promise<LecturerPage | null> {
  try {
    return await get<LecturerPage>(`/api/v1/lecturers/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export type Rewards = {
  percent: number;
  spent: number;
  nextPercent: number;
  remaining: number;
  levels: { percent: number; from: number }[];
  bonus: number;
  friendBonus: number;
  friendCode: string;
  history: { amount: number; reason: "invite" | "spent" | "refund"; createdAt: string }[];
};

export type MemberReview = {
  id: string;
  subject: string;
  lecture: number;
  rating: number;
  text: string;
  private: boolean;
  status: "new" | "published" | "rejected";
  createdAt: string;
  author: string;
  email?: string;
};
