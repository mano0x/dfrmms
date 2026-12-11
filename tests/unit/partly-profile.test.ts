import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { keptChangeOf, keptNotice, repairedNotice } from "../../lib/duplicates";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { ru } from "../../lib/messages/ru";
import { ANONYMISED_COLUMNS } from "../../lib/retention";
import { HOME_ADDRESS_MAX, HOME_ADDRESS_STORED_MAX, MORE_CONTACTS_MAX, MORE_CONTACTS_STORED_MAX, ownProfileInputSchema } from "../../lib/students";
import { VISIT_DAYS, VISIT_PARTS, VISIT_SLOTS_MAX, isVisitSlot, slotOf, slotsFromText, slotsLabel, slotsToText } from "../../lib/visit-slots";

/**
 * The "partly" rows of 11 December 2026 (docs/partly-plan.md), items 8, 7
 * and 4: more news for the students of merged reports (FR-UX-12), the times
 * a student is usually in the room (FR-UX-08), and a home address with a
 * second and third emergency contact (FR-E-01, FR-E-02). Decision D129.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const reports = read("lib/server/reports.ts");
const students = read("lib/server/students.ts");
const profilePage = read("app/student/profile/screen.tsx");
const adminPage = read("app/admin/students/[id]/screen.tsx");
const technicianPage = read("app/technician/screen.tsx");
const setup = read("scripts/appwrite-setup.mjs");

const open = { status: "submitted", assignedToId: null, visitAt: null };

describe("the students of merged reports hear more", () => {
  it("FR-UX-12: a technician, a planned visit and a closing without a repair are each told; nothing else is", () => {
    expect(keptChangeOf(open, { ...open, status: "assigned", assignedToId: "t1" })).toBe("assigned");
    expect(keptChangeOf({ ...open, assignedToId: "t1" }, { ...open, assignedToId: "t2" })).toBe("assigned");
    expect(keptChangeOf({ ...open, assignedToId: "t1" }, { ...open, assignedToId: "t1", visitAt: "2026-12-14T08:00:00.000Z" })).toBe("visit-planned");
    expect(keptChangeOf({ ...open, status: "in_progress" }, { ...open, status: "closed" })).toBe("closed");
    // A note, a new priority, a technician taken off, a visit taken away: nothing.
    expect(keptChangeOf(open, open)).toBeNull();
    expect(keptChangeOf({ ...open, assignedToId: "t1" }, open)).toBeNull();
    expect(keptChangeOf({ ...open, visitAt: "2026-12-14T08:00:00.000Z" }, open)).toBeNull();
    expect(keptChangeOf({ ...open, assignedToId: "t1" }, { ...open, assignedToId: "t1" })).toBeNull();
  });
  it("FR-UX-12: nobody is told twice: \"repaired\" keeps its own notice, and a closing after a repair says nothing new", () => {
    expect(keptChangeOf({ ...open, status: "in_progress", assignedToId: "t1" }, { ...open, status: "resolved", assignedToId: "t1" })).toBeNull();
    expect(keptChangeOf({ ...open, status: "resolved" }, { ...open, status: "closed" })).toBeNull();
    expect(keptChangeOf({ ...open, status: "closed" }, { ...open, status: "closed", assignedToId: "t9" })).toBeNull();
    expect(repairedNotice("Tap drips").type).toBe("fault-duplicate-repaired");
  });
  it("FR-UX-12: a notice names the student's own report only: no other sender, no technician and no time", () => {
    for (const change of ["assigned", "visit-planned", "closed"] as const) {
      const notice = keptNotice(change, "Tap drips");
      expect(notice.type).toBe(`fault-duplicate-${change}`);
      expect(notice.link).toBe("/student");
      expect(notice.body.startsWith("\"Tap drips\" was merged into an earlier report about the same fault. ")).toBe(true);
      expect(notice.body).not.toMatch(/\d/);
      expect(keptNotice(change, "x".repeat(200)).body.length).toBeLessThanOrEqual(300);
    }
    expect(keptNotice("closed", "Tap drips").body).toContain("If the fault is still there, send a new report.");
    // The function is given a title and nothing else, so it cannot name anybody.
    expect(keptNotice.length).toBe(2);
  });
  it("FR-UX-12: the server sends it in the transaction of the change, never to the person who made the change", () => {
    const change = between(reports, "export async function change(", "\n}\n");
    expect(change).toContain("const keptChange = keptChangeOf(report, after);");
    expect(change).toContain("if (sender.studentId === actor.id || messages.some((m) => m.userId === sender.studentId)) continue;\n      messages.push({ userId: sender.studentId, message: keptNotice(keptChange, sender.title) });");
    expect(change.indexOf("keptNotice(keptChange, sender.title)")).toBeLessThan(change.indexOf("await inTransaction("));
    // The senders are read only when there is something to tell.
    expect(change).toContain("if (keptChange) {\n    for (const sender of await duplicateSendersOf(report.id)) {");
  });
});

describe("when a student is usually in the room", () => {
  it("FR-UX-08: a tick is a day of the week and a part of the day; anything else is refused", () => {
    expect(VISIT_DAYS).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(VISIT_PARTS).toEqual(["m", "a", "e"]);
    expect(VISIT_SLOTS_MAX).toBe(21);
    expect(slotOf(3, "e")).toBe("3e");
    for (const good of ["1m", "4a", "7e"]) expect(isVisitSlot(good), good).toBe(true);
    for (const bad of ["0m", "8m", "1x", "1", "m1", "1mm", "", 1, null, undefined, { day: 1 }]) expect(isVisitSlot(bad), String(bad)).toBe(false);
    expect(ownProfileInputSchema.safeParse({ visitSlots: ["1m", "7e"] }).success).toBe(true);
    expect(ownProfileInputSchema.safeParse({ visitSlots: [] }).success).toBe(true);
    for (const bad of [["8m"], ["1m", "nope"], "1m", [1], Array.from({ length: 22 }, () => "1m")]) expect(ownProfileInputSchema.safeParse({ visitSlots: bad }).success, JSON.stringify(bad).slice(0, 30)).toBe(false);
  });
  it("FR-UX-08: the ticks are stored once each, in the order of the week, and read back the same", () => {
    expect(slotsToText(["7e", "1a", "1m", "1a", "3e"])).toBe("1m,1a,3e,7e");
    expect(slotsToText([])).toBe("");
    expect(slotsToText(["x", 4, null])).toBe("");
    expect(slotsFromText("1m,1a,3e,7e")).toEqual(["1m", "1a", "3e", "7e"]);
    expect(slotsFromText(" 3e , 1m ,zz,")).toEqual(["1m", "3e"]);
    for (const none of [null, undefined, "", 7, {}]) expect(slotsFromText(none)).toEqual([]);
    // Every tick there can be fits into the column.
    const all = VISIT_DAYS.flatMap((day) => VISIT_PARTS.map((part) => slotOf(day, part)));
    expect(slotsToText(all).length).toBeLessThanOrEqual(80);
    expect(setup).toContain("text(\"visitSlots\", 80),");
  });
  it("FR-UX-08: the ticks are shown in words, by day, in every language", () => {
    expect(slotsLabel(["1m", "1e", "3a"], en)).toBe("Mon: Morning, Evening; Wed: Afternoon");
    expect(slotsLabel(["7e"], lt)).toBe("Sk: Vakaras");
    expect(slotsLabel(["2m"], ru)).toBe("Вт: Утро");
    expect(slotsLabel([], en)).toBe("");
    expect(slotsLabel(["zz"], en)).toBe("");
  });
  it("FR-UX-08: the student sets them on \"My profile\"; the technician of the job and the administrator see them", () => {
    const own = between(students, "export async function updateOwnProfile", "\n}\n");
    expect(own).toContain("if (input.visitSlots !== undefined) data.visitSlots = slotsToText(input.visitSlots) || null;");
    expect(profilePage).toContain("checked={slots.includes(slot)}");
    expect(profilePage).toContain("visitSlots: slots,");
    // As the best time: only to the technician the report is assigned to.
    const wish = between(reports, "async function withBestTimes", "\n}\n");
    expect(wish).toContain("if (viewer.role !== \"technician\" || reports.length === 0) return reports;");
    expect(wish).toContain("if (!wish || !canViewReport(viewer, r)) return r;");
    expect(wish).toContain("slots: slotsFromText(row.visitSlots),");
    expect(reports).toContain("  bestVisitTime: null,\n  visitSlots: [],");
    expect(technicianPage).toContain("{slotsLabel(selected.visitSlots, messages)}");
    expect(adminPage).toContain("{slotsLabel(visit.visitSlots, messages) || none}");
  });
});

describe("a home address and more emergency contacts", () => {
  const contact = { name: "Ona Jonaitienė", phone: "8 600 11111", relation: "mother" };
  it("FR-E-01: a student may store a home address and a second and third emergency contact; each contact needs a name and a telephone", () => {
    expect(HOME_ADDRESS_MAX).toBe(200);
    expect(MORE_CONTACTS_MAX).toBe(2);
    const parsed = ownProfileInputSchema.parse({ homeAddress: "  Sodų g. 1, Alytus  ", moreContacts: [contact, { ...contact, name: "Jonas Jonaitis", relation: "" }] });
    expect(parsed.homeAddress).toBe("Sodų g. 1, Alytus");
    expect(parsed.moreContacts).toHaveLength(2);
    expect(ownProfileInputSchema.parse({ homeAddress: "", moreContacts: [] })).toEqual({ homeAddress: null, moreContacts: [] });
    expect(ownProfileInputSchema.safeParse({ homeAddress: "x".repeat(201) }).success).toBe(false);
    expect(ownProfileInputSchema.safeParse({ moreContacts: [contact, contact, contact] }).success).toBe(false);
    expect(ownProfileInputSchema.safeParse({ moreContacts: [{ name: "", phone: "8 600 11111", relation: "" }] }).success).toBe(false);
    expect(ownProfileInputSchema.safeParse({ moreContacts: [{ name: "Ona", phone: "", relation: "" }] }).success).toBe(false);
  });
  it("FR-E-01: both are stored encrypted, each under its own key context, and an empty value removes them", () => {
    const own = between(students, "export async function updateOwnProfile", "\n}\n");
    expect(own).toContain("data.homeAddressEnc = input.homeAddress ? fitting(encryptField(input.homeAddress, homeContext(row.$id)), HOME_ADDRESS_STORED_MAX) : null;");
    expect(own).toContain("data.emergencyMoreEnc = input.moreContacts.length ? fitting(encryptField(JSON.stringify(input.moreContacts), moreContactsContext(row.$id)), MORE_CONTACTS_STORED_MAX) : null;");
    expect(students).toContain("const moreContactsContext = (studentId: string) => `users.emergencyMore.${studentId}`;");
    expect(students).toContain("const homeContext = (studentId: string) => `users.homeAddress.${studentId}`;");
    // A value that would not fit its column is refused with words the student can read; it is never cut.
    expect(setup).toContain(`text("homeAddressEnc", ${HOME_ADDRESS_STORED_MAX}),`);
    expect(setup).toContain(`text("emergencyMoreEnc", ${MORE_CONTACTS_STORED_MAX}),`);
    expect(students).toContain("if (stored.length > max) throw new HttpError(400, TOO_LONG_TO_STORE);");
    // The longest address of ordinary letters fits after encryption: three bytes a letter, four characters for three bytes, and the head of the value.
    expect(Math.ceil((HOME_ADDRESS_MAX * 3 * 4) / 3) + 80).toBeLessThanOrEqual(HOME_ADDRESS_STORED_MAX);
  });
  it("FR-E-02: an administrator's page says only whether they are stored; the values come with a reason, in the look that is logged", () => {
    const page = between(students, "export async function getStudent", "\n}\n");
    expect(page).toContain("hasMoreContacts: !!row.emergencyMoreEnc, hasHomeAddress: !!row.homeAddressEnc");
    expect(page).not.toMatch(/readSecret|readEmergency|readMoreContacts|decryptField/);
    expect(between(students, "export async function listStudents", "\n}\n")).not.toMatch(/readSecret|readMoreContacts|homeAddressEnc|emergencyMoreEnc/);
    const look = between(students, "export async function revealContact", "\n}\n");
    expect(look).toContain("requireAdmin(actor);");
    expect(look).toContain("const { reason } = parse<{ reason: string }>(contactReasonSchema, body);");
    expect(look).toContain("type: \"contact-viewed\"");
    // The line is written before anything is returned.
    expect(look.indexOf("await inTransaction(")).toBeLessThan(look.indexOf("moreContacts: readMoreContacts(row)"));
    expect(look).toContain("homeAddress: readSecret(row.homeAddressEnc, homeContext(row.$id))");
    // The page shows "hidden" until then.
    expect(adminPage).toContain("data.contact.hasMoreContacts ? hidden : none");
    expect(adminPage).toContain("data.contact.hasHomeAddress ? hidden : none");
  });
  it("FR-E-02: nobody else is sent them: a report and a technician's job carry neither", () => {
    expect(reports).not.toMatch(/homeAddressEnc|emergencyMoreEnc/);
    expect(technicianPage).not.toMatch(/homeAddress|moreContacts/);
    // When a student who left is anonymised, both are removed with the ticks.
    for (const column of ["homeAddressEnc", "emergencyMoreEnc", "visitSlots"]) expect(ANONYMISED_COLUMNS).toContain(column);
  });
});

describe("the words of these parts", () => {
  it("FR-LO-01: every text is there in English, Lithuanian and Russian, with the same placeholders", () => {
    const keys = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("slots.") || ["profile.emergency.more", "profile.homeAddress", "profile.homeAddress.hint", "student.row.moreContacts", "student.row.homeAddress"].includes(key));
    expect(keys).toHaveLength(12);
    for (const key of keys) {
      expect(lt[key], key).toBeTruthy();
      expect(ru[key], key).toBeTruthy();
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
      expect(placeholdersOf(ru[key]), key).toEqual(placeholdersOf(en[key]));
    }
  });
});
