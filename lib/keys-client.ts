/**
 * Browser-side calls for keys. Every function calls one of the
 * application's own server routes; the server decides who may see and do
 * what (lib/keys.ts) and checks everything again.
 */
import { api } from "./api";
import type { KeyAction, KeyBoard, KeyEventType, KeyFeeAction, KeyFeeState, KeyFees, MyKeyFee, OfficeKeyFee } from "./keys";

export type { KeyBoard };

/** The board of the warden's own dormitory. */
export const fetchKeyBoard = () => api<KeyBoard>("/api/keys");
/** Hand over, take back or replace the key of one bed. */
export const changeKey = (action: KeyAction) => api<{ type: KeyEventType; copy: number; feeCents: number | null }>("/api/keys", { method: "POST", body: action });
/** The student's own key replacement fees. */
export const fetchMyKeyFees = () => api<KeyFees<MyKeyFee>>("/api/keys/fees");
/** All key replacement fees, for the office. */
export const fetchOfficeKeyFees = () => api<KeyFees<OfficeKeyFee>>("/api/keys/fees");
/** Mark one fee as paid, or cancel it with a reason. */
export const markKeyFee = (id: string, action: KeyFeeAction) => api<{ state: KeyFeeState }>(`/api/keys/fees/${encodeURIComponent(id)}`, { method: "PATCH", body: action });
