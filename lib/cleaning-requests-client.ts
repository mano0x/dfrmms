/**
 * Browser-side calls for cleaning complaints and requests for supplies. The
 * server decides who may see and do what (lib/cleaning-requests.ts).
 */
import { api } from "./api";
import type { CleaningRequestStatus, MyCleaning, OfficeCleaningRequest } from "./cleaning-requests";

export type { MyCleaning, OfficeCleaningRequest };

/** The student's schedule and complaints, or the cleaner's dormitories and requests. */
export const fetchMyCleaning = () => api<MyCleaning>("/api/cleaning/requests/mine");
/** A complaint ({ areaId, text }) or a request for supplies ({ dormitoryId, text }). */
export const sendCleaningRequest = (body: { areaId: string; text: string } | { dormitoryId: string; text: string }) => api<{ id: string }>("/api/cleaning/requests", { method: "POST", body });
/** Every request, for the administrator. */
export const fetchOfficeCleaningRequests = () => api<{ requests: OfficeCleaningRequest[] }>("/api/cleaning/requests");
/** Answer one request. */
export const answerCleaningRequest = (id: string, status: "done" | "refused", answer: string) => api<{ status: CleaningRequestStatus }>(`/api/cleaning/requests/${encodeURIComponent(id)}`, { method: "PATCH", body: { status, answer } });
