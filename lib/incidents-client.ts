/**
 * Browser-side calls for incidents. Every function calls one of the
 * application's own server routes; the server decides who may see and do
 * what (lib/incidents.ts) and checks everything again.
 */
import { api } from "./api";
import type { IncidentBoard, IncidentInput, MyIncidents } from "./incidents";

export type { IncidentBoard, MyIncidents };

/** The incidents of the warden's own dormitory and the rooms to choose from. */
export const fetchIncidentBoard = () => api<IncidentBoard>("/api/incidents");
/** Record an incident. The dormitory and the students are the server's to know. */
export const recordIncident = (input: IncidentInput) => api<{ id: string }>("/api/incidents", { method: "POST", body: input });
/** The incidents that name the student. */
export const fetchMyIncidents = () => api<MyIncidents>("/api/incidents/mine");
/** Reply to one incident. */
export const replyToIncident = (id: string, text: string) => api<{ id: string }>(`/api/incidents/${encodeURIComponent(id)}/reply`, { method: "POST", body: { text } });
