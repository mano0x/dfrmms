/**
 * Browser-side calls for the Cleaning pages. Every function calls one of
 * the application's own server routes; the server decides who may see and
 * do what (lib/cleaning.ts) and checks everything again.
 */
import { api } from "./api";
import type { AreaInput, CleaningBoard, MarkInput, MyRounds, RoundState, ScheduleInput } from "./cleaning";

export type { CleaningBoard, MyRounds };

/** The administrator's page: today's rounds, the schedule, and the lists for the form. */
export const fetchCleaning = () => api<CleaningBoard>("/api/cleaning");
export const addCleaningArea = (area: AreaInput) => api<{ id: string }>("/api/cleaning", { method: "POST", body: area });
export const changeCleaningArea = (id: string, schedule: ScheduleInput) => api<{ id: string }>(`/api/cleaning/${encodeURIComponent(id)}`, { method: "PATCH", body: { action: "schedule", ...schedule } });
export const removeCleaningArea = (id: string, reason: string) => api<{ removedAt: string }>(`/api/cleaning/${encodeURIComponent(id)}`, { method: "PATCH", body: { action: "remove", reason } });

/** The cleaner's own rounds of today. */
export const fetchMyRounds = () => api<MyRounds>("/api/cleaning/rounds");
/** Mark a round done, or "could not clean" with what is wrong and why. Only the outcome is sent; the server knows whose round it is. */
export const markCleaningRound = (areaId: string, mark: MarkInput) => api<{ state: RoundState; reportCreated: boolean }>(`/api/cleaning/rounds/${encodeURIComponent(areaId)}`, { method: "POST", body: mark });
