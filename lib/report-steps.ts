/**
 * The steps of a fault report, shown to the student as one row with the
 * present step marked. Pure (no Appwrite, no Next.js, no React) so every
 * rule can be unit tested.
 *
 * A report normally goes: sent, technician assigned, being repaired,
 * repaired, closed. These are the five stored statuses in their order
 * (lib/maintenance.ts); nothing new is stored for the row.
 *
 * The row never says that a step happened when the records do not show it.
 * A report can be closed without a repair (the office closes a duplicate).
 * For a closed report an earlier step counts as done only when the report
 * itself carries its trace: a technician's name, the time work started, the
 * time it was marked as repaired. A step without a trace is "skipped".
 */

export const STEP_KEYS = ["sent", "assigned", "started", "repaired", "closed"] as const;
export type StepKey = (typeof STEP_KEYS)[number];

/** "done": behind us. "now": where the report is. "todo": still to come. "skipped": the report was closed without it, or no record of it exists. */
export type StepState = "done" | "now" | "todo" | "skipped";
export type Step = { key: StepKey; state: StepState };

export const STEP_COUNT = STEP_KEYS.length;

const POSITION: Record<string, number> = { open: 0, assigned: 1, "in-progress": 2, resolved: 3, closed: 4 };

/** The parts of a report the row needs. */
export type Stepped = {
  status: string;
  assignedTo?: string | null;
  assignedToId?: string | null;
  workStartedAt?: string | null;
  resolvedAt?: string | null;
  confirmedAt?: string | null;
  /** How a closed report ended. A rejected report shows "Rejected" as its last step (lib/closing.ts). */
  closeKind?: string | null;
};

/** The words of a step: its own, except that the last step of a rejected report is "Rejected". */
export const stepLabelKey = (key: StepKey, report: Stepped): `steps.${StepKey}` | "steps.rejected" =>
  key === "closed" && report.status === "closed" && report.closeKind === "rejected" ? "steps.rejected" : `steps.${key}`;

/** The number of the present step, 1 to 5. A status this file does not know counts as the first step. */
export const stepNumber = (status: string): number => (POSITION[status] ?? 0) + 1;

/** What the records of a closed report say about each earlier step. */
function happened(report: Stepped): Record<StepKey, boolean> {
  const repaired = !!(report.resolvedAt || report.confirmedAt);
  // Work can be marked as repaired only after it started, and it can start only for a technician.
  const started = repaired || !!report.workStartedAt;
  const assigned = started || !!(report.assignedTo || report.assignedToId);
  return { sent: true, assigned, started, repaired, closed: true };
}

/** The five steps of this report, in order, each with its state. Exactly one is "now". */
export function reportSteps(report: Stepped): Step[] {
  const now = POSITION[report.status] ?? 0;
  const trace = report.status === "closed" ? happened(report) : null;
  return STEP_KEYS.map((key, index) => {
    if (index === now) return { key, state: "now" };
    if (index > now) return { key, state: "todo" };
    return { key, state: trace && !trace[key] ? "skipped" : "done" };
  });
}
