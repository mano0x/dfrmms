/**
 * Browser-side calls for community roles. The server decides who may see and
 * do what (lib/community-roles.ts).
 */
import { api } from "./api";
import type { CommunityRole, MyCommunityRole, OfficeCommunityRole, RoleAction, RoleStatus } from "./community-roles";

export type { MyCommunityRole, OfficeCommunityRole };

/** The student's own requests and roles. */
export const fetchMyCommunityRoles = () => api<{ roles: MyCommunityRole[] }>("/api/community-roles/mine");
/** Ask for a role. */
export const askCommunityRole = (role: CommunityRole) => api<{ id: string }>("/api/community-roles", { method: "POST", body: { role } });
/** Every request and role, for the administrator. */
export const fetchOfficeCommunityRoles = () => api<{ roles: OfficeCommunityRole[] }>("/api/community-roles");
/** Approve, refuse or end. A refusal and an ending carry a reason. */
export const decideCommunityRole = (id: string, action: RoleAction, reason?: string) =>
  api<{ status: RoleStatus }>(`/api/community-roles/${encodeURIComponent(id)}`, { method: "PATCH", body: action === "approve" ? { action } : { action, reason: reason ?? "" } });
