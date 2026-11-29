import { describe, expect, it } from "vitest";
import {
  ADMIN_VIEWS, DEFAULT_VIEW, EMPTY_TODAY, NEW_HOURS, VIEW_LABEL, VIEW_MESSAGE,
  dueOf, elapsed, formatDay, leadMessage, leadSentence, locationText, needsAction, placeParts, queueCards, rowMarks, viewFilter, waitingMessage, waitingText, type TodayCounts,
} from "../../lib/admin-today";
import { en, message } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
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

// Changed on purpose on 2026-11-30 (decision D64): the four large cards became the six small ones of the owner's
// prototype, with what is late first. The numbers and what a click shows did not change.
describe("the six cards", () => {
  it("FR-ADM-06: Overdue first, then Without technician, Emergencies, In progress, Waiting for confirmation and New", () => {
    const cards = queueCards(counts({ overdue: 6, withoutTechnician: 5, emergencies: 4, inProgress: 3, awaitingConfirmation: 2, fresh: 1 }));
    expect(cards.map((c) => en[c.label])).toEqual(["Overdue", "Without technician", "Emergencies, open", "In progress", "Waiting for confirmation", "New, last 24 hours"]);
    expect(cards.map((c) => c.count)).toEqual([6, 5, 4, 3, 2, 1]);
    expect(cards.map((c) => c.view)).toEqual(["overdue", "unassigned", "emergency", "inprogress", "awaiting", "fresh"]);
  });
  it("FR-ADM-06: only the first card, Overdue, stands out, whatever the numbers are", () => {
    for (const c of [counts(), counts({ overdue: 3, emergencies: 9 })]) expect(queueCards(c).map((card) => card.first)).toEqual([true, false, false, false, false, false]);
  });
  it("FR-ADM-06: every card has a name in both languages and leads to the reports it counts", () => {
    for (const card of queueCards(counts())) {
      expect(lt[card.label].length, card.view).toBeGreaterThan(2);
      expect(ADMIN_VIEWS).toContain(card.view);
      expect(Object.keys(viewFilter(card.view)).length, card.view).toBeGreaterThan(0);
    }
    expect(viewFilter("inprogress")).toEqual({ status: "in-progress" });
    expect(viewFilter("emergency")).toEqual({ priority: "critical", active: "1" });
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
      expect(VIEW_LABEL[view], view).toBe(en[VIEW_MESSAGE[view]]);
      expect(lt[VIEW_MESSAGE[view]].length, view).toBeGreaterThan(2);
    }
  });
  it("FR-ADM-09: the list of statuses starts with everything that is not closed, then each status, then all reports", () => {
    expect(ADMIN_VIEWS.slice(0, 7)).toEqual(["active", "open", "assigned", "inprogress", "awaiting", "closed", "all"]);
    expect(VIEW_LABEL.active).toBe("All open statuses");
    expect(viewFilter("open")).toEqual({ status: "open" });
    expect(viewFilter("assigned")).toEqual({ status: "assigned" });
    expect(new Set(ADMIN_VIEWS).size).toBe(ADMIN_VIEWS.length);
  });
});

describe("the sentence under the title, in the reader's language", () => {
  it("FR-UX-26: in English it is word for word the sentence the page had before", () => {
    const cases = [counts(), counts({ awaitingConfirmation: 4, inProgress: 2 }), counts({ overdue: 1 }), counts({ overdue: 3 }), counts({ withoutTechnician: 1 }), counts({ withoutTechnician: 2 }),
      counts({ emergencies: 1 }), counts({ emergencies: 2, overdue: 5 }), counts({ fresh: 1 }), counts({ fresh: 7 }), counts({ fresh: 5, withoutTechnician: 2, overdue: 1 })];
    for (const c of cases) {
      const lead = leadMessage(c);
      expect(message(lead.key, { count: lead.count }), JSON.stringify(c)).toBe(leadSentence(c));
    }
  });
  it("FR-UX-26: every form of the sentence exists in Lithuanian and says the number", () => {
    for (const kind of ["emergency", "overdue", "unassigned", "fresh"] as const) {
      for (const form of ["one", "many"] as const) {
        const key = `queue.lead.${kind}.${form}` as const;
        expect(message(key, { count: 4 }, lt), key).toContain("4");
        expect(lt[key], key).not.toBe(en[key]);
      }
    }
    expect(lt["queue.lead.none"].length).toBeGreaterThan(5);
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
  it("FR-UX-30: the waiting time can be said in the reader's language, and in English it is the same words as before", () => {
    for (const [status, hours] of [["open", 0.5], ["open", 1], ["assigned", 23.9], ["in-progress", 24], ["resolved", 5], ["open", 24 * 12 + 5], ["closed", 72]] as const) {
      const report = { status, createdAt: hoursAgo(hours) };
      const waiting = waitingMessage(report, NOW);
      expect(waiting ? message(waiting.key, { count: waiting.count }) : "", `${status} ${hours}`).toBe(waitingText(report, NOW));
      if (waiting && waiting.count > 0) expect(message(waiting.key, { count: waiting.count }, lt)).toContain(String(waiting.count));
    }
    expect(waitingMessage({ status: "closed", createdAt: hoursAgo(72) }, NOW)).toBeNull();
  });
  it("FR-UX-32: emergencies, urgent and overdue reports stand out; routine ones on time do not", () => {
    expect(rowMarks({ status: "open", priority: "critical", createdAt: hoursAgo(1) }, NOW)).toEqual({ emergency: true, urgent: false, overdue: false, standsOut: true });
    expect(rowMarks({ status: "assigned", priority: "high", createdAt: hoursAgo(1) }, NOW)).toMatchObject({ urgent: true, standsOut: true });
    expect(rowMarks({ status: "open", priority: "low", createdAt: hoursAgo(169) }, NOW)).toEqual({ emergency: false, urgent: false, overdue: true, standsOut: true });
    expect(rowMarks({ status: "open", priority: "low", createdAt: hoursAgo(2) }, NOW).standsOut).toBe(false);
  });
  it("FR-ADM-08: a report is due when its target time ends: 4 hours for critical, 24 for high, 72 for medium, 168 for low", () => {
    const created = "2026-11-28T08:00:00.000Z";
    const at = (priority: string) => dueOf({ status: "open", priority, createdAt: created }, NOW)?.at.toISOString();
    expect(at("critical")).toBe("2026-11-28T12:00:00.000Z");
    expect(at("high")).toBe("2026-11-29T08:00:00.000Z");
    expect(at("medium")).toBe("2026-12-01T08:00:00.000Z");
    expect(at("low")).toBe("2026-12-05T08:00:00.000Z");
  });
  it("FR-ADM-08: it is overdue only after that moment, and only while it is not finished", () => {
    expect(dueOf({ status: "open", priority: "critical", createdAt: hoursAgo(4) }, NOW)?.overdue).toBe(false); // exactly at the target time
    expect(dueOf({ status: "assigned", priority: "critical", createdAt: hoursAgo(4.01) }, NOW)?.overdue).toBe(true);
    expect(dueOf({ status: "in-progress", priority: "low", createdAt: hoursAgo(100) }, NOW)?.overdue).toBe(false);
    for (const status of ["resolved", "closed"]) expect(dueOf({ status, priority: "critical", createdAt: hoursAgo(500) }, NOW), status).toBeNull();
    expect(dueOf({ status: "open", priority: "high", createdAt: "not a date" }, NOW)).toBeNull();
    // The mark on the row and the word in the "Due" column never disagree.
    for (const hours of [1, 5, 30, 200]) {
      const report = { status: "open", priority: "high", createdAt: hoursAgo(hours) };
      expect(dueOf(report, NOW)?.overdue, String(hours)).toBe(rowMarks(report, NOW).overdue);
    }
  });
  it("FR-ADM-08: the place of a report is its dormitory with a room or a shared area, in parts", () => {
    expect(placeParts({ dormitory: "Dormitory A", roomNumber: "204" })).toEqual({ dormitory: "Dormitory A", room: "204", area: null });
    expect(placeParts({ dormitory: "Dormitory A", roomNumber: "204", locationType: "shared", area: "kitchen" })).toEqual({ dormitory: "Dormitory A", room: null, area: "kitchen" });
    // A fault counts as being in a shared area only when the area is named; otherwise it is in the reporter's room.
    expect(placeParts({ dormitory: "Dormitory A", roomNumber: "204", locationType: "shared", area: null })).toEqual({ dormitory: "Dormitory A", room: "204", area: null });
    expect(placeParts({ dormitory: " Dormitory A ", roomNumber: "" })).toEqual({ dormitory: "Dormitory A", room: null, area: null });
    for (const none of [{}, { dormitory: null, roomNumber: "204" }, { dormitory: "  " }]) expect(placeParts(none)).toEqual({ dormitory: null, room: null, area: null });
  });
  it("FR-UX-32: a finished report no longer stands out, whatever its priority", () => {
    for (const status of ["resolved", "closed"]) {
      expect(rowMarks({ status, priority: "critical", createdAt: hoursAgo(500) }, NOW).standsOut, status).toBe(false);
    }
  });
});
