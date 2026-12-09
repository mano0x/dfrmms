/**
 * Browser-side calls for the duty numbers of the dormitories. Every
 * function calls one of the application's own server routes; the server
 * checks that the caller is an administrator (lib/emergency.ts).
 */
import { api } from "./api";
import type { DutyPhoneForAdmin } from "./emergency";

export type { DutyPhoneForAdmin };

/** The administrator's list: every dormitory in use, with or without a number. */
export const fetchDutyPhones = async () => (await api<{ dormitories: DutyPhoneForAdmin[] }>("/api/emergency")).dormitories;
/** Set the number of one dormitory; an empty one takes it off the public page. */
export const saveDutyPhone = (dormitoryId: string, phone: string) =>
  api<DutyPhoneForAdmin>(`/api/emergency/${encodeURIComponent(dormitoryId)}`, { method: "PATCH", body: { phone } });
