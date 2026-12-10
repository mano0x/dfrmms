/**
 * Browser-side calls for the dormitory texts and the residence
 * confirmations. Every function calls one of the application's own server
 * routes; the server decides who may see and do what (lib/dorm-documents.ts).
 */
import { api } from "./api";
import type { ConfirmationRequest, ConfirmationStatus, DocumentAdminView, DocumentInput, DocumentKind, StudentDocuments } from "./dorm-documents";

export type { ConfirmationRequest, DocumentAdminView, StudentDocuments };

/** One text of one dormitory, for the administrator. */
export const fetchDocument = (dormitoryId: string, kind: DocumentKind | "") =>
  api<DocumentAdminView>(`/api/documents?dormitoryId=${encodeURIComponent(dormitoryId)}&kind=${encodeURIComponent(kind)}`);
/** Publish a new version. */
export const publishDocument = (input: DocumentInput) => api<{ id: string; version: number }>("/api/documents", { method: "POST", body: input });
/** The student's own texts and confirmations. */
export const fetchMyDocuments = () => api<StudentDocuments>("/api/documents/mine");
/** Confirm the rules, or accept the agreement with the typed name. */
export const acceptDocument = (documentId: string, typedName?: string) => api<{ acceptedAt: string; version: number }>("/api/documents/accept", { method: "POST", body: typedName === undefined ? { documentId } : { documentId, typedName } });
/** A student asks for a residence confirmation. */
export const requestConfirmation = (purpose: string) => api<{ id: string }>("/api/confirmations", { method: "POST", body: purpose ? { purpose } : {} });
/** The administrator's list of requests. */
export const fetchConfirmations = () => api<{ requests: ConfirmationRequest[] }>("/api/confirmations");
/** Issue or refuse one request. */
export const answerConfirmation = (id: string, body: { action: "issue"; signerName: string; signerPosition: string } | { action: "refuse"; reason: string }) =>
  api<{ status: ConfirmationStatus }>(`/api/confirmations/${encodeURIComponent(id)}`, { method: "PATCH", body });
