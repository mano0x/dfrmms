/**
 * Browser-side calls for the Staff page. Every function calls one of the
 * application's own server routes; the server decides who may see and do
 * what (lib/staff.ts) and checks everything again.
 */
import { api } from "./api";
import type { StaffPerson } from "./staff";

export type { StaffPerson };
export type StaffList = { staff: StaffPerson[]; dormitories: { id: string; name: string }[] };

const one = (id: string, body: Record<string, unknown>) => api(`/api/staff/${encodeURIComponent(id)}`, { method: "PATCH", body });

export const fetchStaffList = () => api<StaffList>("/api/staff");
export const fetchStaff = async () => (await fetchStaffList()).staff;
/** Mark a warden or a technician as on leave, or as available again. Only the yes or no is sent; the server reads who the person is. */
export const setStaffLeave = (id: string, onLeave: boolean) => one(id, { action: "leave", onLeave }) as Promise<{ onLeaveAt: string | null }>;
/** Edit a staff account. The server writes only what belongs to the person's role. */
export const editStaff = (id: string, input: { name: string; dormitoryId: string | null; trades: string[] }) => one(id, { action: "edit", ...input }) as Promise<{ changed: string[] }>;
/** Close a staff account with a reason, or open it again. */
export const setStaffClosed = (id: string, closed: boolean, reason?: string) => one(id, { action: "close", closed, reason: closed ? reason : undefined }) as Promise<{ closedAt: string | null }>;
/** Give all open work of one person to another of the same role. The answer says how many moved and how many stayed. */
export const reassignStaffWork = (id: string, toId: string) => one(id, { action: "reassign", toId }) as Promise<{ moved: number; stayed: number }>;
