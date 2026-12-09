/**
 * User profile rows (name, role and role-specific details). Server only.
 *
 * The table still has the old text columns for the dormitory and the room.
 * They are not read here on purpose: where a resident lives comes from
 * their allocations (lib/server/accommodation.ts).
 */
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Category, Role } from "../maintenance";
import { parseTrades } from "../staff";

export type Profile = {
  id: string;
  name: string;
  email: string;
  role: Role;
  specialization: string | null;
  /** The dormitory a warden runs. Null for every other role. */
  wardenDormitoryId: string | null;
  /** Since when a warden or a technician is on leave (lib/staff.ts). Null when they are not, and for every other role. */
  onLeaveAt: string | null;
  /** The kinds of fault a technician repairs (lib/staff.ts). Empty: every kind, and for every other role. */
  trades: Category[];
  /** Since when the account is closed or suspended. Null when it is open. */
  closedAt: string | null;
  createdAt: string | null;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function toProfile(row: any): Profile {
  return {
    id: row.$id,
    name: row.name,
    email: row.email,
    role: row.role,
    specialization: row.specialization ?? null,
    wardenDormitoryId: row.role === "warden" ? row.wardenDormitoryId ?? null : null,
    onLeaveAt: row.role === "warden" || row.role === "technician" ? row.onLeaveAt ?? null : null,
    trades: row.role === "technician" ? parseTrades(row.trades) : [],
    closedAt: row.suspendedAt ?? null,
    createdAt: row.createdAt ?? null,
  };
}

export async function getProfile(userId: string): Promise<Profile | null> {
  try {
    const row = await adminServices().tablesDB.getRow({ databaseId: DATABASE_ID, tableId: TABLES.users, rowId: userId });
    return toProfile(row);
  } catch {
    return null;
  }
}
