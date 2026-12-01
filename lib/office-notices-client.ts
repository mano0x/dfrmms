/**
 * Browser-side calls for the notices of the dormitory office. Every
 * function calls one of the application's own server routes; the server
 * decides who may see and do what (lib/office-notices.ts).
 */
import { api } from "./api";
import type { NoticeBanner, OfficeNotice } from "./office-notices";

export type { NoticeBanner, OfficeNotice };

export type NewNotice = { title: string; message: string; type: string; dormitoryId: string | null; startsAt: string; endsAt: string };

/** The administrator's list. */
export const fetchOfficeNotices = async () => (await api<{ notices: OfficeNotice[] }>("/api/office-notices")).notices;
/** The banners for the student who is signed in. If they cannot be read, the page shows none. */
export const fetchNoticeBanners = async () => (await api<{ banners: NoticeBanner[] }>("/api/office-notices")).banners ?? [];
export const publishOfficeNotice = (input: NewNotice) => api<{ id: string }>("/api/office-notices", { method: "POST", body: input });
export const removeOfficeNotice = (id: string, reason: string) =>
  api<{ removedAt: string }>(`/api/office-notices/${encodeURIComponent(id)}`, { method: "PATCH", body: { action: "remove", reason } });
