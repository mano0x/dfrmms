/**
 * Browser-side calls for the student's welcome cards and first-week
 * checklist. The server decides everything (lib/server/onboarding.ts).
 */
import { api } from "./api";
import type { MyOnboarding } from "./onboarding";

export type { MyOnboarding };

export const fetchOnboarding = () => api<MyOnboarding>("/api/onboarding");
export const finishWelcome = () => api<{ welcomeDone: true }>("/api/onboarding/welcome", { method: "POST", body: {} });
export const tickItem = (itemKey: string, done: boolean) => api<{ itemKey: string; done: boolean }>("/api/onboarding/tick", { method: "POST", body: { itemKey, done } });
