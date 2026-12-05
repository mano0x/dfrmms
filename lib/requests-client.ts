/**
 * Browser-side calls for the requests to the office. Every function calls
 * one of the application's own server routes; the server decides who may
 * see and do what (lib/requests.ts) and checks everything again.
 */
import { api } from "./api";
import type { MyRequests, RequestTopic, RequestsBoard } from "./requests";

export type { MyRequests, RequestsBoard };

/** The student's own requests and how many more they can send. */
export const fetchMyRequests = () => api<MyRequests>("/api/requests/mine");
/** Send a request. Who sends it and where they live are the server's to know. */
export const sendOfficeRequest = (input: { topic: RequestTopic; subject: string; body: string }) => api<{ id: string }>("/api/requests", { method: "POST", body: input });
/** The office's list. */
export const fetchRequests = () => api<RequestsBoard>("/api/requests");
/** Answer one request, once. */
export const answerOfficeRequest = (id: string, answer: string) => api<{ answeredAt: string }>(`/api/requests/${encodeURIComponent(id)}`, { method: "PATCH", body: { answer } });
