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
/** Put one application that waits on the waiting list, with a note the applicant reads. */
export const listRoomApplication = (id: string, text: string) => api<{ listedAt: string }>(`/api/applications/${encodeURIComponent(id)}/list`, { method: "POST", body: { text } });
/** Accept one application and make the student's account from it, with an invitation e-mail. */
export const addStudentFromApplication = (id: string, studentNumber: string, text: string) =>
  api<{ status: string; decidedAt: string; studentId: string; invitationSent: boolean }>(`/api/applications/${encodeURIComponent(id)}/student`, { method: "POST", body: { studentNumber, text } });
/** The applicant withdraws an application that still waits. The code travels in the body. */
export const withdrawRoomApplication = (code: string) => api<{ status: string; withdrawnAt: string }>("/api/applications/withdraw", { method: "POST", body: { code } });
/** Accept or reject one application, once. */
export const decideRoomApplication = (id: string, action: "accept" | "reject", text: string) =>
  api<{ status: string; decidedAt: string }>(`/api/applications/${encodeURIComponent(id)}`, { method: "PATCH", body: { action, text } });
