/**
 * Browser-side calls for events for students. Every function calls one of
 * the application's own server routes; the server decides who may see and
 * do what (lib/dorm-events.ts) and checks everything again.
 */
import { api } from "./api";
import type { EventAction, EventProposal, EventStatus, StaffEventInput, StaffEvents, StudentEvents } from "./dorm-events";

export type { StaffEvents, StudentEvents };
type Changed = { status: EventStatus; taken: number; mine: boolean };

/** The published events of the student's dormitory and the student's own proposals. */
export const fetchStudentEvents = () => api<StudentEvents>("/api/dorm-events/mine");
/** The events a warden or an administrator runs. */
export const fetchStaffEvents = () => api<StaffEvents>("/api/dorm-events");
/** A student proposes an event; staff make one that is published at once. */
export const sendEvent = (input: EventProposal | StaffEventInput) => api<{ id: string; status: EventStatus }>("/api/dorm-events", { method: "POST", body: input });
/** One thing with one event: take, give-back, withdraw (student); publish, refuse, cancel (staff). */
export const actOnEvent = (id: string, action: EventAction) => api<Changed>(`/api/dorm-events/${encodeURIComponent(id)}`, { method: "PATCH", body: action });
