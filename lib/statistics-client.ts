/**
 * Browser-side calls for the Statistics page. Every function calls one of
 * the application's own server routes; the server decides who may see the
 * numbers (lib/statistics.ts) and counts them.
 */
import { ApiError, api } from "./api";
import type { StatPeriod, Statistics } from "./statistics";

export type { Statistics };

export const fetchStatistics = (period: StatPeriod) => api<Statistics>(`/api/statistics?period=${encodeURIComponent(period)}`);

/** Ask the server for the file and hand it to the browser to save. The server writes the export to the security event log first. */
export async function exportStatistics(period: StatPeriod, lang: string): Promise<void> {
  const response = await fetch("/api/statistics/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ period, lang }), credentials: "same-origin" });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(data?.error || "The report could not be exported. Please try again.", response.status);
  }
  const name = /filename="([A-Za-z0-9._-]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? "statistics.csv";
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
