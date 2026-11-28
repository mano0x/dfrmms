import { describe, expect, it } from "vitest";
import {
  ADMIN_VIEWS, DEFAULT_VIEW, EMPTY_TODAY, NEW_HOURS, VIEW_LABEL,
  elapsed, formatDay, leadSentence, locationText, needsAction, rowMarks, todayCards, viewFilter, waitingText, type TodayCounts,
} from "../../lib/admin-today";
import { reportFilterSchema } from "../../lib/report-list";

const NOW = new Date("2026-11-28T12:00:00.000Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000).toISOString();
const counts = (over: Partial<TodayCounts> = {}): TodayCounts => ({ ...EMPTY_TODAY, ...over });

describe("what needs action today", () => {
  it("FR-UX-26: the page leads with what needs action, not with reassurance", () => {
    expect(leadSentence(counts({ overdue: 1 }))).toBe("1 report is overdue.");
    expect(leadSentence(counts({ overdue: 3 }))).toBe("3 reports are overdue.");
    expect(leadSentence(counts({ withoutTechnician: 2 }))).toBe("2 reports have no technician.");
    for (const c of [counts({ overdue: 1 }), counts({ withoutTechnician: 1 }), counts({ emergencies: 1 }), counts({ fresh: 1 })]) {
      expect(leadSentence(c)).not.toMatch(/every|all good|nothing needs/i);
    }
  });
  it("FR-UX-26: only when nothing waits does it say so", () => {
    expect(leadSentence(counts())).toBe("Nothing needs your action right now.");
    expect(leadSentence(counts({ awaitingConfirmation: 4 }))).toBe("Nothing needs your action right now."); // those wait for residents, not for the administrator
  });
  it("FR-UX-10: emergencies come first, then overdue reports, reports without a technician and new ones", () => {
    const all = needsAction(counts({ fresh: 5, withoutTechnician: 2, overdue: 1, emergencies: 1, awaitingConfirmation: 3 }));
    expect(all.map((i) => i.view)).toEqual(["emergency", "overdue", "unassigned", "fresh"]);
    expect(all.map((i) => i.text)).toEqual([
      "1 emergency report is not finished", "1 report is overdue", "2 reports have no technician", "5 reports came in during the last 24 hours",
    ]);
    expect(leadSentence(counts({ fresh: 5, overdue: 1, emergencies: 2 }))).toBe("2 emergency reports are not finished.");
  });
  it("FR-UX-10: what has a count of zero is not listed", () => {
    expect(needsAction(counts())).toEqual([]);
    expect(needsAction(counts({ overdue: 2 })).map((i) => i.view)).toEqual(["overdue"]);
  });
  it("FR-UX-10: every line leads to the reports it counts", () => {
    for (const item of needsAction(counts({ fresh: 1, withoutTechnician: 1, overdue: 1, emergencies: 1 }))) {
      expect(ADMIN_VIEWS).toContain(item.view);
      expect(Object.keys(viewFilter(item.view)).length).toBeGreaterThan(0);
    }
  });
});

describe("the four cards", () => {
  it("FR-UX-28: New, Without technician, Overdue and Waiting for confirmation, in that order", () => {
    const cards = todayCards(counts({ fresh: 4, withoutTechnician: 3, overdue: 2, awaitingConfirmation: 1 }));
    expect(cards.map((c) => c.label)).toEqual(["New", "Without technician", "Overdue", "Waiting for confirmation"]);
    expect(cards.map((c) => c.count)).toEqual([4, 3, 2, 1]);
    expect(cards.map((c) => c.view)).toEqual(["fresh", "unassigned", "overdue", "awaiting"]);
  });
  it("FR-UX-28: clicking a card filters the list to exactly what the card counts", () => {
    expect(viewFilter("fresh")).toEqual({ fresh: "1" });
    expect(viewFilter("unassigned")).toEqual({ assigned: "none" });
    expect(viewFilter("overdue")).toEqual({ overdue: "1" });
    expect(viewFilter("awaiting")).toEqual({ status: "resolved" });
    expect(NEW_HOURS).toBe(24);
  });
  it("FR-UX-28: every view gives a filter the server accepts, and has a name", () => {
    for (const view of ADMIN_VIEWS) {
      expect(reportFilterSchema.safeParse(viewFilter(view)).success, view).toBe(true);
      expect(VIEW_LABEL[view].length, view).toBeGreaterThan(2);
    }
  });
});

describe("which reports are shown", () => {
  it("FR-UX-27: the page opens with active reports; closed ones are hidden", () => {
    expect(DEFAULT_VIEW).toBe("active");
    expect(viewFilter("active")).toEqual({ active: "1" });
  });
  it("FR-UX-27: closed reports are shown only when asked for", () => {
    expect(viewFilter("closed")).toEqual({ status: "closed" });
    expect(viewFilter("all")).toEqual({});
    expect(viewFilter("emergency")).toEqual({ priority: "critical", active: "1" });
    expect(reportFilterSchema.safeParse({ active: "yes" }).success).toBe(false);
    expect(reportFilterSchema.safeParse({ fresh: "0" }).success).toBe(false);
  });
});

describe("one row", () => {
  it("FR-UX-29: the location is the dormitory and the room or area, never a lone dot", () => {
    expect(locationText({ dormitory: "Dormitory A", roomNumber: "204" })).toBe("Dormitory A, room 204");
    expect(locationText({ dormitory: "Dormitory A", roomNumber: "204", locationType: "shared", area: "kitchen" })).toBe("Dormitory A, kitchen (shared area)");
  });
  it("FR-UX-29: a report without a location says so", () => {
    for (const report of [{}, { dormitory: null, roomNumber: null }, { dormitory: "", roomNumber: "" }, { dormitory: "  ", roomNumber: "204" }]) {
      expect(locationText(report), JSON.stringify(report)).toBe("No location");
    }
    expect(locationText({ dormitory: "Dormitory A", roomNumber: "" })).toBe("Dormitory A"); // a dormitory without a room is still a place
    for (const report of [{}, { dormitory: "Dormitory A" }, { dormitory: "A", roomNumber: "1" }]) expect(locationText(report)).not.toMatch(/^[\s·.,]*$|·\s*$|^\s*·/);
  });
  it("FR-UX-30: a date reads \"28 Nov 2026\", in the dormitory's time zone", () => {
    expect(formatDay("2026-11-28T10:00:00.000Z")).toBe("28 Nov 2026");
    expect(formatDay("2026-11-28T22:30:00.000Z")).toBe("29 Nov 2026"); // half past midnight in Vilnius
    expect(formatDay(null)).toBe("—");
    expect(formatDay("not a date")).toBe("—");
  });
  it("FR-UX-30: the waiting time is the real elapsed time, rounded down", () => {
    expect(elapsed(hoursAgo(0.5), NOW)).toBe("less than an hour");
    expect(elapsed(hoursAgo(1), NOW)).toBe("1 hour");
    expect(elapsed(hoursAgo(23.9), NOW)).toBe("23 hours");
    expect(elapsed(hoursAgo(24), NOW)).toBe("1 day");
    expect(elapsed(hoursAgo(24 * 12 + 5), NOW)).toBe("12 days");
    expect(elapsed(new Date(NOW.getTime() + 5000), NOW)).toBe("less than an hour"); // a clock slightly ahead
  });
  it("FR-UX-30: a report that is not closed says how long it has been waiting; a closed one does not", () => {
    expect(waitingText({ status: "open", createdAt: hoursAgo(72) }, NOW)).toBe("waiting 3 days");
    expect(waitingText({ status: "resolved", createdAt: hoursAgo(5) }, NOW)).toBe("waiting 5 hours");
    expect(waitingText({ status: "closed", createdAt: hoursAgo(72) }, NOW)).toBe("");
  });
  it("FR-UX-32: emergencies, urgent and overdue reports stand out; routine ones on time do not", () => {
    expect(rowMarks({ status: "open", priority: "critical", createdAt: hoursAgo(1) }, NOW)).toEqual({ emergency: true, urgent: false, overdue: false, standsOut: true });
    expect(rowMarks({ status: "assigned", priority: "high", createdAt: hoursAgo(1) }, NOW)).toMatchObject({ urgent: true, standsOut: true });
    expect(rowMarks({ status: "open", priority: "low", createdAt: hoursAgo(169) }, NOW)).toEqual({ emergency: false, urgent: false, overdue: true, standsOut: true });
    expect(rowMarks({ status: "open", priority: "low", createdAt: hoursAgo(2) }, NOW).standsOut).toBe(false);
  });
  it("FR-UX-32: a finished report no longer stands out, whatever its priority", () => {
    for (const status of ["resolved", "closed"]) {
      expect(rowMarks({ status, priority: "critical", createdAt: hoursAgo(500) }, NOW).standsOut, status).toBe(false);
    }
  });
});
