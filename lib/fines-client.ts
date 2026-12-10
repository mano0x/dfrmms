/**
 * Browser-side calls for fines. Every function calls one of the
 * application's own server routes; the server decides who may see and do
 * what (lib/fines.ts) and checks everything again.
 */
import { api } from "./api";
import type { FineAction, FineInput, MyFine, OfficeFines } from "./fines";

export type { MyFine, OfficeFines };

/** The student's own fines. */
export const fetchMyFines = () => api<{ fines: MyFine[]; openCents: number }>("/api/fines/mine");
/** Every fine, for the administrator. */
export const fetchOfficeFines = () => api<OfficeFines>("/api/fines");
/** Give a fine. */
export const giveFine = (input: FineInput) => api<{ id: string }>("/api/fines", { method: "POST", body: input });
/** One thing with one fine. */
export const actOnFine = (id: string, action: FineAction) => api<MyFine>(`/api/fines/${encodeURIComponent(id)}`, { method: "PATCH", body: action });
