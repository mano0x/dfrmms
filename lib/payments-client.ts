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

/** Correct the amount of one charge (whole cents), with a reason. */
export const changeChargeAmount = (id: string, amountCents: number, reason: string) =>
  api<{ paidAt: string | null }>(`/api/payments/${encodeURIComponent(id)}`, { method: "PATCH", body: { action: "amount", amountCents, reason } });
/** Cancel a charge that should not exist, with a reason; or restore a cancelled one. */
export const cancelCharge = (id: string, reason: string) => api<{ paidAt: string | null }>(`/api/payments/${encodeURIComponent(id)}`, { method: "PATCH", body: { action: "cancel", reason } });
export const restoreCharge = (id: string) => api<{ paidAt: string | null }>(`/api/payments/${encodeURIComponent(id)}`, { method: "PATCH", body: { action: "restore" } });
/** Set the monthly rent of a room type, in whole cents. */
export const setRoomTypeRent = (roomTypeId: string, rentCents: number) =>
  api<{ rentCents: number }>(`/api/payments/rents/${encodeURIComponent(roomTypeId)}`, { method: "PATCH", body: { rentCents } });

/** The answer to a student's "I have paid" when the money did not arrive, with a reason the student reads. */
export const markNotReceived = (id: string, reason: string) =>
  api<{ paidAt: string | null }>(`/api/payments/${encodeURIComponent(id)}`, { method: "PATCH", body: { action: "not-received", reason } });

/** The student's own charges. */
export const fetchMyRent = () => api<MyRent>("/api/payments/mine");
/** "I have paid": the student's own charge of one month then waits for the office. Only the month is sent. */
export const claimPaid = (month: Month) => api<{ claimedAt: string }>("/api/payments/mine/claim", { method: "POST", body: { month } });
