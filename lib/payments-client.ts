/**
 * Browser-side calls for the Payments pages. Every function calls one of
 * the application's own server routes; the server decides who may see and
 * do what (lib/payments.ts) and checks everything again.
 */
import { api } from "./api";
import type { Month, MyRent, PaymentsBoard } from "./payments";

export type { MyRent, PaymentsBoard };

/** The administrator's page for one month. */
export const fetchPayments = (month?: Month) => api<PaymentsBoard>(`/api/payments${month ? `?month=${encodeURIComponent(month)}` : ""}`);
/** Create the charges of a month. Only the month is sent; the server decides who is charged and how much. */
export const createRentCharges = (month: Month) => api<{ month: Month; created: number; existing: number; noRent: number }>("/api/payments", { method: "POST", body: { month } });
export const markChargePaid = (id: string) => api<{ paidAt: string | null }>(`/api/payments/${encodeURIComponent(id)}`, { method: "PATCH", body: { action: "paid" } });
export const markChargeUnpaid = (id: string, reason: string) => api<{ paidAt: string | null }>(`/api/payments/${encodeURIComponent(id)}`, { method: "PATCH", body: { action: "unpaid", reason } });

/** The student's own charges. */
export const fetchMyRent = () => api<MyRent>("/api/payments/mine");
