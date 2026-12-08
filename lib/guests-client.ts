/**
 * Browser-side calls for guests. Every function calls one of the
 * application's own server routes; the server decides who may see and do
 * what (lib/guests.ts) and checks everything again.
 */
import { api } from "./api";
import type { GuestAction, GuestBoard, GuestInput, GuestStatus, MyGuests } from "./guests";

export type { GuestBoard, MyGuests };
type Changed = { status: GuestStatus; checkedInAt: string | null; checkedOutAt: string | null };

/** The student's own guests and the overnight guests they are asked about. */
export const fetchMyGuests = () => api<MyGuests>("/api/guests/mine");
/** Register a guest. Who the host is and where they live are the server's to know. */
export const registerGuest = (input: GuestInput) => api<{ id: string; status: GuestStatus }>("/api/guests", { method: "POST", body: input });
/** The board of the warden's own dormitory. */
export const fetchGuestBoard = () => api<GuestBoard>("/api/guests");
/** One thing with one visit: agree, disagree, cancel (student); approve, refuse, check-in, check-out (warden). */
export const actOnGuest = (id: string, action: GuestAction) => api<Changed>(`/api/guests/${encodeURIComponent(id)}`, { method: "PATCH", body: action });
