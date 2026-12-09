/**
 * Browser-side calls for the applications for a room. Every function calls
 * one of the application's own server routes; the server checks everything
 * again (lib/applications.ts, lib/server/applications.ts). The first two
 * need no account; the other two are for an administrator.
 */
import { api } from "./api";
import type { ApplicationAnswer, ApplicationsBoard } from "./applications";

export type { ApplicationAnswer, ApplicationsBoard };

export type ApplicationForm = { fullName: string; email: string; phone: string; dormitoryId: string; moveInDate: string; message: string; language: "en" | "lt"; privacyRead: boolean };

/** Send an application. The answer is the code, shown once. */
export const sendRoomApplication = (input: ApplicationForm) => api<{ code: string }>("/api/applications", { method: "POST", body: input });
/** Read the answer with the code. The code travels in the body, never in an address. */
export const readApplicationAnswer = (code: string) => api<ApplicationAnswer>("/api/applications/status", { method: "POST", body: { code } });
/** The office's list. */
export const fetchApplications = () => api<ApplicationsBoard>("/api/applications");
/** Accept or reject one application, once. */
export const decideRoomApplication = (id: string, action: "accept" | "reject", text: string) =>
  api<{ status: string; decidedAt: string }>(`/api/applications/${encodeURIComponent(id)}`, { method: "PATCH", body: { action, text } });
