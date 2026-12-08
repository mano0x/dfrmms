/**
 * Browser-side calls for the office times. Every function calls one of the
 * application's own server routes; the server decides who may see and do
 * what (lib/office-times.ts) and checks everything again.
 */
import { api } from "./api";
import type { DayTimes, OfficeTimes, OfficeTimesForAdmin, OfficeTimesList } from "./office-times";

export type { OfficeTimes, OfficeTimesForAdmin };

/** The office times the signed-in student may see: their own dormitory, or all dormitories when they have no room. */
export const fetchOfficeTimes = () => api<OfficeTimesList>("/api/office-times");
/** The administrator's list: every dormitory in use, with who set the times. */
export const fetchOfficeTimesForAdmin = async () => (await api<OfficeTimesList<OfficeTimesForAdmin>>("/api/office-times")).offices;
/** Save the times of one dormitory. */
export const saveOfficeTimes = (dormitoryId: string, days: DayTimes[], note: string) =>
  api<OfficeTimesForAdmin>(`/api/office-times/${encodeURIComponent(dormitoryId)}`, { method: "PATCH", body: { days, note } });
