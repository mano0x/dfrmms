/**
 * Browser calls for the second step at sign-in (item 26 of the order of
 * 2026-12-07). The rules are in lib/second-step.ts; the server checks
 * everything again.
 */
import { ApiError, api } from "./api";
import type { AuthUser } from "./AuthContext";
import type { MessageKey } from "./messages/en";
import type { SecondStepState } from "./second-step";

/** The sign-in with a password answers with the person, or says that a code is still needed. */
export type SignInAnswer = { user: AuthUser; secondStep?: undefined } | { secondStep: true; user?: undefined };

export const finishSignIn = (code: string) => api<{ user: AuthUser }>("/api/auth/second-step", { method: "POST", body: { code } });
export const cancelSignIn = () => api("/api/auth/second-step", { method: "DELETE" });

const own = <T>(body: Record<string, unknown>) => api<T>("/api/auth/second-factor", { method: "POST", body });
export const fetchSecondStep = () => api<SecondStepState>("/api/auth/second-factor");
export const startSecondStep = () => own<{ key: string; link: string }>({ action: "start" });
export const confirmSecondStepApp = (code: string) => own<{ recoveryCodes: string[] }>({ action: "confirm", code });
export const switchOnSecondStep = () => own<SecondStepState>({ action: "on" });
export const switchOffSecondStep = (code: string) => own<SecondStepState>({ action: "off", code });

export const fetchStaffSecondStep = (staffId: string) => api<{ on: boolean }>(`/api/staff/${encodeURIComponent(staffId)}/second-step`);
export const resetStaffSecondStep = (staffId: string, reason: string) =>
  api<{ on: boolean; changed: boolean }>(`/api/staff/${encodeURIComponent(staffId)}/second-step`, { method: "POST", body: { reason } });

/** The words for a refusal, by its kind, for a reader who does not read the server's English sentence. */
export const secondStepErrorKey = (err: unknown): MessageKey => {
  const status = err instanceof ApiError ? err.status : 0;
  if (status === 400 || status === 401) return "secondStep.error.wrong";
  if (status === 429) return "secondStep.error.locked";
  return "secondStep.error.other";
};
