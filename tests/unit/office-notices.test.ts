import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import {
  BANNERS_SHOWN, NOTICES_PER_HOUR, NOTICE_MAX_DAYS, NOTICE_MESSAGE_MAX, NOTICE_TITLE_MAX, NOTICE_TYPES, bannersFor, canManageNotices, canReadNotices, isShownTo,
  noticeInputSchema, noticeLimitProblem, noticeState, noticeTimes, removeProblem, removeReasonSchema, sortForOffice, typedMoment,
} from "../../lib/office-notices";
import { SETTINGS } from "../../lib/settings";

/**
 * Fast mode, section 5: notices from the dormitory office to students
 * (docs/office-notices.md). The rules. Requirements FR-NOT-01 to FR-NOT-05.
 * Decision D81. The pages and the server are tested in
 * tests/unit/office-notices-pages.test.ts. Drafts, editing and the
 * notification (Group E of the order of 2026-12-07) are tested in
 * tests/unit/office-notices-edit.test.ts.
 */
const admin: Actor = { id: "a1", name: "Ona Admin", role: "admin" };
const student: Actor = { id: "s1", name: "Asta Student", role: "student" };
const others: Actor[] = [{ id: "t1", name: "Tomas Technician", role: "technician" }, { id: "w1", name: "Vida Warden", role: "warden", dormitoryId: "d1" }];
const now = new Date("2026-12-02T10:00:00.000Z"); // 12:00 in Vilnius
const notice = (over: Record<string, unknown> = {}) => ({ id: "n1", type: "planned-work", dormitoryId: null as string | null, startsAt: "2026-12-02T08:00:00.000Z", endsAt: null as string | null, removedAt: null as string | null, ...over });
const good = { title: "Hot water off on Tuesday", message: "The boiler is being serviced.", type: "planned-work" };

describe("writing a notice", () => {
  it("FR-NOT-01: only an administrator publishes and removes notices; students and administrators read them", () => {
    expect(canManageNotices(admin)).toBe(true);
    for (const other of [student, ...others]) expect(canManageNotices(other), other.role).toBe(false);
    expect(canReadNotices(admin)).toBe(true);
    expect(canReadNotices(student)).toBe(true);
    for (const other of others) expect(canReadNotices(other), other.role).toBe(false);
  });
  it("FR-NOT-01: a notice has a title, a message and a type; who sees it is all dormitories or one", () => {
    expect([...NOTICE_TYPES]).toEqual(["planned-work", "urgent", "announcement"]);
    const parsed = noticeInputSchema.parse({ ...good, title: "  Hot water off  ", dormitoryId: "" });
    expect(parsed).toMatchObject({ title: "Hot water off", dormitoryId: null });
    expect(noticeInputSchema.parse({ ...good, dormitoryId: "dorm-a" }).dormitoryId).toBe("dorm-a");
    expect(noticeInputSchema.parse(good).dormitoryId).toBeNull();
    expect(noticeInputSchema.parse({ ...good, dormitoryId: null }).dormitoryId).toBeNull();
    for (const bad of [
      { title: "ab" }, { title: "x".repeat(NOTICE_TITLE_MAX + 1) }, { title: undefined }, { message: "abcd" }, { message: "x".repeat(NOTICE_MESSAGE_MAX + 1) }, { message: undefined },
      { type: "party" }, { type: undefined }, { dormitoryId: "not an id!" }, { dormitoryId: 5 }, { startsAt: "tomorrow" }, { endsAt: "2026-12-03 09:00" }, { startsAt: "2026-12-03T25:00" },
    ]) expect(noticeInputSchema.safeParse({ ...good, ...bad }).success, JSON.stringify(bad)).toBe(false);
    expect(noticeInputSchema.safeParse({ ...good, title: "x".repeat(NOTICE_TITLE_MAX), message: "x".repeat(NOTICE_MESSAGE_MAX) }).success).toBe(true);
    expect([NOTICE_TITLE_MAX, NOTICE_MESSAGE_MAX]).toEqual([120, 1000]);
  });
  it("FR-NOT-02: the start and the end are typed on the dormitory's clock; no start means now, no end means until it is removed", () => {
    // 09:00 in Vilnius is 07:00 UTC in December and 06:00 UTC in July.
    expect(typedMoment("2026-12-03T09:00")?.toISOString()).toBe("2026-12-03T07:00:00.000Z");
    expect(typedMoment("2026-07-03T09:00")?.toISOString()).toBe("2026-07-03T06:00:00.000Z");
    expect(typedMoment("2026-02-31T09:00")).toBeNull();
    expect(noticeTimes({}, now)).toEqual({ ok: true, times: { startsAt: now, endsAt: null } });
    expect(noticeTimes({ startsAt: "", endsAt: "" }, now)).toEqual({ ok: true, times: { startsAt: now, endsAt: null } });
    const planned = noticeTimes({ startsAt: "2026-12-03T09:00", endsAt: "2026-12-03T13:00" }, now);
    expect(planned).toEqual({ ok: true, times: { startsAt: new Date("2026-12-03T07:00:00.000Z"), endsAt: new Date("2026-12-03T11:00:00.000Z") } });
    // A start in the past is allowed (a notice about something that has begun); an end must still be to come.
    expect(noticeTimes({ startsAt: "2026-12-01T09:00" }, now).ok).toBe(true);
  });
  it("FR-NOT-02: an end before the start, an end that has passed, a day that does not exist and a time too far away are refused", () => {
    const problem = (input: { startsAt?: string; endsAt?: string }) => { const r = noticeTimes(input, now); return r.ok ? null : r.problem; };
    expect(problem({ startsAt: "2026-12-03T13:00", endsAt: "2026-12-03T09:00" })).toBe("The end must be after the start.");
    expect(problem({ startsAt: "2026-12-03T09:00", endsAt: "2026-12-03T09:00" })).toBe("The end must be after the start.");
    expect(problem({ startsAt: "2026-12-01T09:00", endsAt: "2026-12-02T09:00" })).toMatch(/The end has already passed/);
    expect(problem({ startsAt: "2026-02-31T09:00" })).toMatch(/The start is a day or time that does not exist/);
    expect(problem({ endsAt: "2026-02-31T09:00" })).toMatch(/The end is a day or time that does not exist/);
    expect(SETTINGS.officeNoticeMaxDays).toBe(90);
    expect(NOTICE_MAX_DAYS).toBe(90);
    expect(problem({ startsAt: "2027-06-01T09:00" })).toBe("Choose a start within 90 days of today.");
    expect(problem({ startsAt: "2026-01-01T09:00" })).toBe("Choose a start within 90 days of today.");
    expect(problem({ endsAt: "2027-06-01T09:00" })).toBe("Choose an end within the next 90 days.");
  });
  it("FR-NOT-01: twenty notices an hour for one administrator, and the number is in the settings file", () => {
    expect(SETTINGS.officeNoticesPerHour).toBe(20);
    expect(NOTICES_PER_HOUR).toBe(20);
    expect(noticeLimitProblem(19)).toBeNull();
    expect(noticeLimitProblem(20)).toMatch(/At most 20 notices can be published in an hour/);
  });
});

describe("the state of a notice, and who sees it", () => {
  it("FR-NOT-03: a notice is scheduled before its start, active from then, ended after its end, and removed for good", () => {
    expect(noticeState(notice({ startsAt: "2026-12-02T10:00:01.000Z" }), now)).toBe("scheduled");
    expect(noticeState(notice({ startsAt: "2026-12-02T10:00:00.000Z" }), now)).toBe("active");
    expect(noticeState(notice(), now)).toBe("active");
    expect(noticeState(notice({ endsAt: "2026-12-02T12:00:00.000Z" }), now)).toBe("active");
    expect(noticeState(notice({ endsAt: "2026-12-02T10:00:00.000Z" }), now)).toBe("ended");
    expect(noticeState(notice({ endsAt: "2026-12-02T09:00:00.000Z" }), now)).toBe("ended");
    // Removed wins over everything else.
    for (const over of [{}, { startsAt: "2026-12-05T10:00:00.000Z" }, { endsAt: "2026-12-02T09:00:00.000Z" }]) expect(noticeState(notice({ ...over, removedAt: "2026-12-02T09:30:00.000Z" }), now)).toBe("removed");
  });
  it("FR-NOT-04: a student sees an active notice for all dormitories or for their own, and no other", () => {
    expect(isShownTo(notice(), "d1", now)).toBe(true);
    expect(isShownTo(notice({ dormitoryId: "d1" }), "d1", now)).toBe(true);
    expect(isShownTo(notice({ dormitoryId: "d2" }), "d1", now)).toBe(false);
    // A student without a room sees only what is for all dormitories.
    expect(isShownTo(notice(), null, now)).toBe(true);
    expect(isShownTo(notice({ dormitoryId: "d1" }), null, now)).toBe(false);
    expect(isShownTo(notice({ dormitoryId: "d1" }), undefined, now)).toBe(false);
    // Not before it starts, not after it ends, never once it is removed.
    expect(isShownTo(notice({ startsAt: "2026-12-03T08:00:00.000Z" }), "d1", now)).toBe(false);
    expect(isShownTo(notice({ endsAt: "2026-12-02T09:00:00.000Z" }), "d1", now)).toBe(false);
    expect(isShownTo(notice({ removedAt: "2026-12-02T09:00:00.000Z" }), "d1", now)).toBe(false);
  });
  it("FR-NOT-04: the banners are the three most pressing: urgent, then planned work, then announcements, the newest first", () => {
    const list = [
      notice({ id: "announce", type: "announcement", startsAt: "2026-12-02T09:00:00.000Z" }),
      notice({ id: "work-old", type: "planned-work", startsAt: "2026-12-01T08:00:00.000Z" }),
      notice({ id: "urgent", type: "urgent", startsAt: "2026-11-30T08:00:00.000Z" }),
      notice({ id: "work-new", type: "planned-work", startsAt: "2026-12-02T08:00:00.000Z" }),
      notice({ id: "other-dormitory", type: "urgent", dormitoryId: "d2" }),
      notice({ id: "later", type: "urgent", startsAt: "2026-12-05T08:00:00.000Z" }),
      notice({ id: "gone", type: "urgent", removedAt: "2026-12-02T09:00:00.000Z" }),
    ];
    expect(BANNERS_SHOWN).toBe(3);
    expect(bannersFor(list, "d1", now).map((n) => n.id)).toEqual(["urgent", "work-new", "work-old"]);
    expect(bannersFor(list, "d2", now).map((n) => n.id)).toEqual(["other-dormitory", "urgent", "work-new"]);
    expect(bannersFor([], "d1", now)).toEqual([]);
  });
  it("FR-NOT-03: the administrator's list shows what is active first, then what is coming, then what is over", () => {
    const list = [
      notice({ id: "ended", endsAt: "2026-12-02T09:00:00.000Z" }), notice({ id: "coming", startsAt: "2026-12-05T08:00:00.000Z" }),
      notice({ id: "active-old", startsAt: "2026-12-01T08:00:00.000Z" }), notice({ id: "active-new" }), notice({ id: "removed", removedAt: "2026-12-02T09:00:00.000Z" }),
    ];
    expect(sortForOffice(list, now).map((n) => n.id)).toEqual(["active-new", "active-old", "coming", "ended", "removed"]);
  });
});

describe("removing a notice", () => {
  it("FR-NOT-05: only an administrator removes a notice, once, and with a reason", () => {
    expect(removeProblem(admin, notice())).toBeNull();
    for (const other of [student, ...others]) expect(removeProblem(other, notice()), other.role).toBe("Only an administrator can remove a notice.");
    expect(removeProblem(admin, notice({ removedAt: "2026-12-02T09:00:00.000Z" }))).toBe("This notice is already removed.");
    expect(removeReasonSchema.parse({ reason: "  Wrong day.  " }).reason).toBe("Wrong day.");
    for (const bad of [{}, { reason: "" }, { reason: "ab" }, { reason: "x".repeat(201) }, { reason: 5 }]) expect(removeReasonSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
});
