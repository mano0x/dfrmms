/**
 * Browser-side calls for the Staff page. Every function calls one of the
 * application's own server routes; the server decides who may see and do
 * what (lib/staff.ts) and checks everything again.
 */
import { api } from "./api";
import type { StaffPerson } from "./staff";

export type { StaffPerson };

export const fetchStaff = async () => (await api<{ staff: StaffPerson[] }>("/api/staff")).staff;
/** Mark a warden or a technician as on leave, or as available again. Only the yes or no is sent; the server reads who the person is. */
export const setStaffLeave = (id: string, onLeave: boolean) =>
  api<{ onLeaveAt: string | null }>(`/api/staff/${encodeURIComponent(id)}`, { method: "PATCH", body: { action: "leave", onLeave } });
