/**
 * Browser-side calls for moving out. Every function calls one of the
 * application's own server routes; the server decides who may see and do
 * what (lib/move-out.ts) and checks everything again.
 */
import { api } from "./api";
import type { MoveOutBoard, MoveOutDecided, MyMoveOutState } from "./move-out";

export type { MoveOutBoard, MoveOutDecided, MyMoveOutState };

/** The student's own request and whether they have a room to move out of. */
export const fetchMyMoveOut = () => api<MyMoveOutState>("/api/move-out/mine");
/** "I am moving out" on a day. Who asks and which stay it is are the server's to know. */
export const askToMoveOut = (date: string) => api<{ id: string }>("/api/move-out", { method: "POST", body: { date } });
/** The office's list. */
export const fetchMoveOuts = () => api<MoveOutBoard>("/api/move-out");
/** Confirm one request: the stay ends, the bed is free and the account is suspended. */
export const confirmMoveOut = (id: string) => api<MoveOutDecided>(`/api/move-out/${encodeURIComponent(id)}`, { method: "PATCH", body: { action: "confirm" } });
/** Refuse one request, with a reason the student reads. */
export const refuseMoveOut = (id: string, reason: string) => api<MoveOutDecided>(`/api/move-out/${encodeURIComponent(id)}`, { method: "PATCH", body: { action: "refuse", reason } });
