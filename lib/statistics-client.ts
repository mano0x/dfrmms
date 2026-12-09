/**
 * Browser-side calls for the Statistics page. Every function calls one of
 * the application's own server routes; the server decides who may see the
 * numbers (lib/statistics.ts) and counts them.
 */
import { ApiError, api } from "./api";
import type { DayRange, ListedReport, StatChoice, StatPick, Statistics } from "./statistics";

/** The numbers, what they are for, and the dormitories the page can choose from. */
export type StatisticsAnswer = Statistics & { range: DayRange | null; dormitoryId: string | null; dormitories: { key: string; name: string }[] };
export type { ListedReport, Statistics };

/** What the page asks for: a period, the two days of a typed period, and one dormitory or all. */
export type StatAsk = { period: StatChoice; from?: string; to?: string; dormitoryId?: string };

const search = (values: Record<string, string | undefined>): string =>
  new URLSearchParams(Object.entries(values).filter((pair): pair is [string, string] => !!pair[1])).toString();

export const fetchStatistics = (ask: StatAsk) => api<StatisticsAnswer>(`/api/statistics?${search(ask)}`);

/** The reports one number counts, the newest first. */
export const fetchStatReports = (ask: StatAsk, pick: StatPick, key?: string) =>
  api<{ total: number; reports: ListedReport[] }>(`/api/statistics/reports?${search({ ...ask, pick, key })}`);

/** Ask the server for the file and hand it to the browser to save. The server writes the export to the security event log first. */
export async function exportStatistics(ask: StatAsk, lang: string): Promise<void> {
  const response = await fetch("/api/statistics/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...ask, lang }), credentials: "same-origin" });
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
