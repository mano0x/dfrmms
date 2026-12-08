import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import {
  KEY_CHANGES_PER_HOUR, KEY_EVENT_TYPES, KEY_FEE_MARKS_PER_HOUR, KEY_FEE_REASON_MAX, KEY_REPLACEMENT_FEE_CENTS, canMarkKeyFee, canRunKeys, canSeeKeyFees, feeMarkLimitProblem, handOverProblem, keyActionSchema,
  keyDetail, keyFeeActionSchema, keyFeeDetail, keyFeeProblem, keyFeeStateOf, keyLimitProblem, keyPlace, keyStateOf, keyStatesByBed, nextKeyEvent, openCentsOf, receiversOf, withStudentProblem,
} from "../../lib/keys";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { ROLES } from "../../lib/roles";
import { SETTINGS, UNCONFIRMED_SETTINGS } from "../../lib/settings";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const actor = (role: Actor["role"], dormitoryId?: string): Actor => ({ id: "u1", name: "Somebody", role, dormitoryId });
const event = (type: string, studentId: string, copy: number, createdAt: string, bedId = "bed-a") => ({ bedId, type, studentId, copy, createdAt });
const AT_OFFICE = { holderId: null, copy: 1, since: null };
const WITH_STUDENT = { holderId: "s1", copy: 1, since: "2026-12-01T10:00:00.000Z" };
const fits = { livesInRoom: true, mayReceive: true, holdsAnotherKey: false };

describe("keys: the warden hands over and takes back", () => {
  it("FR-WAR-13: only a warden who has a dormitory handles keys", () => {
    for (const role of ROLES) expect(canRunKeys(actor(role, "dorm-a")), role).toBe(role === "warden");
    expect(canRunKeys(actor("warden"))).toBe(false);
    const route = read("app/api/keys/route.ts");
    expect(route.match(/requireCaller\(request, \["warden"\]\)/g)).toHaveLength(2);
    expect(read("app/warden/keys/page.tsx")).toContain("requirePage(\"/warden/keys\")");
  });
  it("FR-WAR-13: where a key is comes from the newest event of its bed; a bed without events has its first key at the office", () => {
    expect(keyStateOf([])).toEqual(AT_OFFICE);
    expect(keyStateOf([event("handed-over", "s1", 1, "2026-12-01T10:00:00.000Z")])).toEqual(WITH_STUDENT);
    // The order of the rows does not matter, and the database's "+00:00" reads like "Z".
    expect(keyStateOf([event("taken-back", "s1", 1, "2026-12-05T10:00:00.000+00:00"), event("handed-over", "s1", 1, "2026-12-01T10:00:00.000Z")])).toEqual(AT_OFFICE);
    // After a replacement the student holds the next copy.
    expect(keyStateOf([event("handed-over", "s1", 1, "2026-12-01T10:00:00.000Z"), event("replaced", "s1", 2, "2026-12-03T10:00:00.000Z")])).toEqual({ holderId: "s1", copy: 2, since: "2026-12-03T10:00:00.000Z" });
    // The copy is remembered when the key comes back.
    expect(keyStateOf([event("replaced", "s1", 2, "2026-12-03T10:00:00.000Z"), event("taken-back", "s1", 2, "2026-12-04T10:00:00.000Z")])).toEqual({ holderId: null, copy: 2, since: null });
    const states = keyStatesByBed([event("handed-over", "s1", 1, "2026-12-01T10:00:00.000Z", "bed-a"), event("handed-over", "s2", 1, "2026-12-01T11:00:00.000Z", "bed-b"), event("taken-back", "s2", 1, "2026-12-02T11:00:00.000Z", "bed-b")]);
    expect(states.get("bed-a")?.holderId).toBe("s1");
    expect(states.get("bed-b")?.holderId).toBeNull();
    expect(states.get("bed-c")).toBeUndefined();
    expect([...KEY_EVENT_TYPES]).toEqual(["handed-over", "taken-back", "replaced"]);
  });
  it("FR-WAR-13: one key per bed: it goes to the student of that bed, or to a student of the room who has no bed yet", () => {
    const residents = [{ id: "a1", bedId: "bed-a" }, { id: "a2", bedId: null }, { id: "a3", bedId: "bed-c" }];
    expect(receiversOf("bed-a", residents).map((r) => r.id)).toEqual(["a1"]);
    // Nobody has bed B: the student without a bed can get its key; the student of bed C cannot.
    expect(receiversOf("bed-b", residents).map((r) => r.id)).toEqual(["a2"]);
    expect(receiversOf("bed-b", [{ id: "a3", bedId: "bed-c" }])).toEqual([]);
    expect(receiversOf("bed-a", [])).toEqual([]);
  });
  it("FR-WAR-13: a key is handed over only when it is at the office, to a student of the room who has no other key", () => {
    expect(handOverProblem(AT_OFFICE, fits)).toBeNull();
    expect(handOverProblem(WITH_STUDENT, fits)).toBe("This key is already with a student. Take it back first.");
    expect(handOverProblem(AT_OFFICE, { ...fits, livesInRoom: false })).toBe("This student does not live in this room today.");
    expect(handOverProblem(AT_OFFICE, { ...fits, mayReceive: false })).toBe("This bed belongs to another student.");
    expect(handOverProblem(AT_OFFICE, { ...fits, holdsAnotherKey: true })).toBe("This student already has a key. Take it back first.");
  });
  it("FR-WAR-13: a key is taken back only from a student who has it", () => {
    expect(withStudentProblem(WITH_STUDENT, "take-back")).toBeNull();
    expect(withStudentProblem(AT_OFFICE, "take-back")).toBe("This key is at the office. There is nothing to take back.");
    expect(nextKeyEvent(AT_OFFICE, "hand-over", "s1")).toEqual({ type: "handed-over", studentId: "s1", copy: 1 });
    expect(nextKeyEvent(WITH_STUDENT, "take-back", "s1")).toEqual({ type: "taken-back", studentId: "s1", copy: 1 });
  });
  it("FR-WAR-13: the page sends the bed and the ID of a stay, never the ID of an account", () => {
    expect(keyActionSchema.safeParse({ action: "hand-over", bedId: "bed-a", allocationId: "stay-1" }).success).toBe(true);
    expect(keyActionSchema.safeParse({ action: "hand-over", bedId: "bed-a" }).success).toBe(false);
    expect(keyActionSchema.safeParse({ action: "take-back", bedId: "bed-a" }).success).toBe(true);
    expect(keyActionSchema.safeParse({ action: "take-back" }).success).toBe(false);
    expect(keyActionSchema.safeParse({ action: "replace", bedId: "../x" }).success).toBe(false);
    expect(keyActionSchema.safeParse({ action: "delete", bedId: "bed-a" }).success).toBe(false);
    // Whatever else a request carries is dropped: the student, the dormitory and the copy are the server's to know.
    expect(keyActionSchema.parse({ action: "take-back", bedId: "bed-a", studentId: "s9", dormitoryId: "d9", copy: 7 })).toEqual({ action: "take-back", bedId: "bed-a" });
    const server = read("lib/server/keys.ts");
    expect(server).toContain("const resident = room.residents.find((r) => r.allocationId === act.allocationId);");
    expect(server).toContain("studentId = resident.residentId;");
    expect(server).toContain("studentId = state.holderId;");
  });
  it("FR-WAR-13: the events of a key are only added, with the log entry, in one transaction, one change at a time", () => {
    const server = read("lib/server/keys.ts");
    const fn = server.slice(server.indexOf("export async function changeKey("), server.indexOf("/* The replacement fees"));
    expect(fn).toContain("return oneAtATime(\"keys\", dormitoryId, async () => {");
    expect(fn).toContain("await inTransaction(async (transactionId) => {");
    expect(fn).toContain("data: { bedId: bed.id, roomId: room.id, dormitoryId, type: next.type, studentId, copy: next.copy, byId: actor.id, createdAt: at },");
    expect(fn).toContain("type: \"key-changed\"");
    expect(fn).toContain("permissions: []");
    // No function changes or deletes an event of a key.
    expect(server).not.toMatch(/updateRow\(\{ \.\.\.eventTable|deleteRow/);
    expect(keyDetail("handed-over", keyPlace("204", "A"), 1)).toBe("Key of Room 204, bed A handed over (copy 1).");
    expect(keyDetail("taken-back", keyPlace("204", "A"), 1)).toBe("Key of Room 204, bed A taken back (copy 1).");
  });
  it("FR-WAR-13: at most 120 key changes of one warden in an hour", () => {
    expect(KEY_CHANGES_PER_HOUR).toBe(SETTINGS.keyChangesPerHour);
    expect(keyLimitProblem(119)).toBeNull();
    expect(keyLimitProblem(120)).toBe("At most 120 key changes can be made in an hour. Please try again later.");
    expect(read("lib/server/keys.ts")).toContain("throw new HttpError(429, over);");
  });
  it("FR-WAR-13: the page shows every room and bed with where the key is, and every change first asks", () => {
    const page = read("app/warden/keys/screen.tsx");
    expect(page).toContain("t(\"keys.state.student\", { name, date: bed.since ? momentLabel(bed.since, dates) : \"\" }) : t(\"keys.state.office\")");
    expect(page.match(/<ConfirmAsk/g)).toHaveLength(1);
    expect(page.match(/changeKey\(/g)).toHaveLength(1);
    for (const action of ["take-back", "replace", "hand-over"]) expect(page, action).toContain(`setAsking({ bedId: bed.bedId, action: "${action}" })`);
    expect(page).toContain("<label htmlFor={`key-to-${bed.bedId}`} className=\"sr-only\">");
    expect(en["keys.lead"]).toContain("One key per bed.");
  });
  it("FR-WAR-17: a warden gets only the beds and keys of their own dormitory; another bed is \"not found\"", () => {
    const server = read("lib/server/keys.ts");
    expect(server).toContain(".map(toEvent).filter((event) => event.dormitoryId === dormitoryId);");
    expect(server).toContain("const room = rooms.find((r) => r.beds.some((bed) => bed.id === act.bedId));");
    expect(server).toContain("if (!room || !bed) throw new HttpError(404, NOT_FOUND);");
    const people = read("lib/server/dormitory-people.ts");
    expect(people).toContain(".filter((room) => room.dormitoryId === dormitoryId && room.active !== false)");
    // The board carries names and IDs of stays, never the ID of an account.
    const board = server.slice(server.indexOf("export async function keyBoard("), server.indexOf(" * Hand a key over, take it back"));
    expect(board).not.toMatch(/residentId: |studentId: |holderId: /);
  });
});

describe("keys: a lost key and its fee", () => {
  it("FR-WAR-14: a replacement is given to the student who has the key, and it is the next copy", () => {
    expect(withStudentProblem(WITH_STUDENT, "replace")).toBeNull();
    expect(withStudentProblem(AT_OFFICE, "replace")).toBe("This key is at the office. A replacement is given to the student who lost the key.");
    expect(nextKeyEvent(WITH_STUDENT, "replace", "s1")).toEqual({ type: "replaced", studentId: "s1", copy: 2 });
    expect(nextKeyEvent({ ...WITH_STUDENT, copy: 2 }, "replace", "s1").copy).toBe(3);
    expect(keyDetail("replaced", keyPlace("204", "A"), 2)).toBe("Key of Room 204, bed A replaced after a loss (copy 2).");
  });
  it("FR-WAR-14: the replacement and the fee are saved together, and the student and the office are told", () => {
    const server = read("lib/server/keys.ts");
    const fn = server.slice(server.indexOf("export async function changeKey("), server.indexOf("/* The replacement fees"));
    const transaction = fn.slice(fn.indexOf("await inTransaction("));
    expect(transaction).toContain("...feeTable, rowId: ID.unique(), transactionId, permissions: [],");
    expect(transaction).toContain("keyEventId: eventId, amountCents: KEY_REPLACEMENT_FEE_CENTS, createdById: actor.id, createdAt: at");
    expect(transaction).toContain("title: \"You have a key replacement fee\"");
    // The office is told the place, never who.
    expect(transaction).toContain("body: `${place}: a fee of ${amount} EUR waits on the Payments page.`");
    // No fee without a replacement.
    expect(transaction.indexOf("if (replaced) {")).toBeLessThan(transaction.indexOf("...feeTable"));
  });
  it("FR-WAR-14: the fee is a setting in whole cents that no dormitory has confirmed", () => {
    expect(KEY_REPLACEMENT_FEE_CENTS).toBe(SETTINGS.keyReplacementFeeCents);
    expect(Number.isInteger(KEY_REPLACEMENT_FEE_CENTS) && KEY_REPLACEMENT_FEE_CENTS > 0).toBe(true);
    expect(UNCONFIRMED_SETTINGS.map((entry) => entry.name)).toContain("keyReplacementFeeCents");
    // The pages call it the default amount.
    expect(en["keyfees.office.lead"]).toContain("default amount");
    const page = read("app/warden/keys/screen.tsx");
    expect(page).toContain("note={asking.action === \"replace\" ? t(\"keys.replace.note\", { fee }) : undefined}");
  });
  it("FR-PAY-12: a student reads their own key fees; an administrator reads all; nobody else reads any", () => {
    for (const role of ROLES) expect(canSeeKeyFees(actor(role)), role).toBe(role === "student" || role === "admin");
    expect(read("app/api/keys/fees/route.ts")).toContain("requireCaller(request, [\"student\", \"admin\"])");
    const server = read("lib/server/keys.ts");
    expect(server).toContain("const fees = rows.map(toFee).filter((fee) => fee.studentId === actor.id).map(forStudent);");
    // What a student gets holds no ID of any account.
    const forStudent = server.slice(server.indexOf("const forStudent = "), server.indexOf(" * The key replacement fees: a student gets"));
    expect(forStudent).not.toMatch(/studentId|createdById|paidById|cancelledById/);
    expect(read("app/student/payments/screen.tsx")).toContain("<MyKeyFees />");
    const parts = read("components/KeyFees.tsx");
    expect(parts.slice(parts.indexOf("export function MyKeyFees("), parts.indexOf("export function OfficeKeyFees("))).toContain("if (!fees || fees.fees.length === 0) return null;");
  });
  it("FR-PAY-12: only an administrator marks a fee as paid or cancels it; the warden does not handle money", () => {
    for (const role of ROLES) expect(canMarkKeyFee(actor(role, "dorm-a")), role).toBe(role === "admin");
    expect(read("app/api/keys/fees/[id]/route.ts")).toContain("requireCaller(request, [\"admin\"])");
    expect(read("app/admin/payments/screen.tsx")).toContain("<OfficeKeyFees />");
  });
  it("FR-PAY-12: a cancellation needs a reason of 3 to 200 characters; \"paid\" takes nothing else", () => {
    expect(keyFeeActionSchema.safeParse({ action: "paid" }).success).toBe(true);
    expect(keyFeeActionSchema.parse({ action: "cancel", reason: "  The key was found.  " })).toEqual({ action: "cancel", reason: "The key was found." });
    expect(keyFeeActionSchema.safeParse({ action: "cancel" }).success).toBe(false);
    expect(keyFeeActionSchema.safeParse({ action: "cancel", reason: "no" }).success).toBe(false);
    expect(keyFeeActionSchema.safeParse({ action: "cancel", reason: "x".repeat(KEY_FEE_REASON_MAX + 1) }).success).toBe(false);
    expect(keyFeeActionSchema.safeParse({ action: "delete" }).success).toBe(false);
    // An amount in the request is dropped: it comes from the settings file.
    expect(keyFeeActionSchema.parse({ action: "paid", amountCents: 1 })).toEqual({ action: "paid" });
  });
  it("FR-PAY-12: a fee is decided once and never deleted", () => {
    const open = { paidAt: null, cancelledAt: null };
    expect(keyFeeStateOf(open)).toBe("open");
    expect(keyFeeStateOf({ ...open, paidAt: "2026-12-10T10:00:00.000Z" })).toBe("paid");
    expect(keyFeeStateOf({ ...open, cancelledAt: "2026-12-10T10:00:00.000Z" })).toBe("cancelled");
    expect(keyFeeProblem(open)).toBeNull();
    expect(keyFeeProblem({ ...open, paidAt: "2026-12-10T10:00:00.000Z" })).toBe("This fee is already marked as paid.");
    expect(keyFeeProblem({ ...open, cancelledAt: "2026-12-10T10:00:00.000Z" })).toBe("This fee is already cancelled.");
    const server = read("lib/server/keys.ts");
    const fn = server.slice(server.indexOf("export async function markKeyFee("));
    expect(fn).toContain("return oneAtATime(\"key-fee\", feeId, async () => {");
    expect(fn).toContain("data: paid ? { paidAt: at, paidById: actor.id } : { cancelledAt: at, cancelledById: actor.id, cancelReason: act.reason }");
    expect(fn).toContain("type: \"key-fee-marked\"");
    expect(server).not.toContain("deleteRow");
    // The log says the amount and what was done, never the reason a person wrote.
    expect(keyFeeDetail("paid", 1000)).toBe("Key replacement fee of 10.00 EUR marked as paid.");
    expect(keyFeeDetail("cancel", 1000)).toBe("Key replacement fee of 10.00 EUR cancelled, with a reason.");
  });
  it("FR-PAY-12: the sum to pay counts only the fees that are open, in whole cents", () => {
    expect(openCentsOf([{ amountCents: 1000, state: "open" }, { amountCents: 1000, state: "paid" }, { amountCents: 1000, state: "cancelled" }, { amountCents: 500, state: "open" }])).toBe(1500);
    expect(openCentsOf([])).toBe(0);
    expect(KEY_FEE_MARKS_PER_HOUR).toBe(60);
    expect(feeMarkLimitProblem(59)).toBeNull();
    expect(feeMarkLimitProblem(60)).toBe("At most 60 key fees can be marked in an hour. Please try again later.");
  });
  it("FR-PAY-12: both buttons of the office ask first, and the reason has a label", () => {
    const parts = read("components/KeyFees.tsx");
    const office = parts.slice(parts.indexOf("export function OfficeKeyFees("));
    expect(office.match(/<ConfirmAsk/g)).toHaveLength(1);
    expect(office.match(/markKeyFee\(/g)).toHaveLength(1);
    expect(office).toContain("setAsking({ id: fee.id, action: \"paid\" })");
    expect(office).toContain("setAsking({ id: fee.id, action: \"cancel\" })");
    expect(office).toContain("<label htmlFor={`key-fee-reason-${fee.id}`}");
    expect(office).toContain("disabled={asking.action === \"cancel\" && reason.trim().length < KEY_FEE_REASON_MIN}");
  });
  it("FR-UX-04: every text of keys and key fees exists in English and Lithuanian, with the same placeholders", () => {
    const sources = [read("app/warden/keys/screen.tsx"), read("components/KeyFees.tsx")].join("\n");
    const keys = [...new Set([...sources.matchAll(/"(key(?:s|fees)\.[A-Za-z.]+)"/g)].map((m) => m[1]))];
    expect(keys.length).toBeGreaterThanOrEqual(50);
    for (const key of keys) {
      expect(en[key as MessageKey], key).toBeTruthy();
      expect(lt[key as MessageKey], key).toBeTruthy();
      expect(placeholdersOf(lt[key as MessageKey]), key).toEqual(placeholdersOf(en[key as MessageKey]));
    }
    // No page of the feature shows the word the owner does not want to see.
    for (const key of keys) expect(`${en[key as MessageKey]} ${lt[key as MessageKey]}`.toUpperCase(), key).not.toContain("SAMPLE");
  });
});
