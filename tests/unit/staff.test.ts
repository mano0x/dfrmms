import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { mayOpen, tabsFor } from "../../lib/roles";
import { OWNER_VISIBLE_TYPES, SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES } from "../../lib/security-events";
import { SETTINGS } from "../../lib/settings";
import {
  LEAVE_CHANGES_PER_HOUR, ON_LEAVE_MESSAGE, STAFF_JOBS_SHOWN, STAFF_ROLES, assignOnLeaveProblem, canManageStaff, isOnLeave, isOpenTaskOf, isStaffRole, leaveDetail,
  leaveInputSchema, leaveLimitProblem, leaveNotice, leaveProblem, sortStaff, staffSummary,
} from "../../lib/staff";

/**
 * Fast mode, section 4: Staff (docs/staff.md). The simple version: one list
 * by role, what a person covers, their open tasks, and "on leave"; a person
 * on leave gets no new work. Requirements FR-STF-01 to FR-STF-05. Decision D80.
 */
/** A file of the project as text, with the line endings of every computer read as one. */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/staff.ts");
const reportsServer = read("lib/server/reports.ts");
const profilesServer = read("lib/server/profiles.ts");
const routes = { list: read("app/api/staff/route.ts"), one: read("app/api/staff/[id]/route.ts") };
const page = read("app/admin/staff/screen.tsx");
const pageGuard = read("app/admin/staff/page.tsx");
const panel = read("components/QueueReport.tsx");
const queue = read("app/admin/screen.tsx");
const setup = read("scripts/appwrite-setup.mjs");

const admin: Actor = { id: "a1", name: "Ona Admin", role: "admin" };
const others: Actor[] = [
  { id: "t1", name: "Tomas Technician", role: "technician" }, { id: "s1", name: "Asta Student", role: "student" }, { id: "w1", name: "Vida Warden", role: "warden", dormitoryId: "d1" },
];

describe("who is staff, and who sees the list", () => {
  // Changed on purpose on 2026-12-08 (Group E of the order of 2026-12-07, item 19): the list now also holds the cleaners.
  // Before, the list was ["technician", "warden"] and a cleaner was not staff here.
  it("FR-STF-01: the list holds technicians, wardens and cleaners; only an administrator sees it", () => {
    expect([...STAFF_ROLES]).toEqual(["technician", "warden", "cleaner"]);
    for (const role of ["technician", "warden", "cleaner"]) expect(isStaffRole(role), role).toBe(true);
    for (const role of ["student", "admin", "", null, undefined, 5]) expect(isStaffRole(role), String(role)).toBe(false);
    expect(canManageStaff(admin)).toBe(true);
    for (const other of others) expect(canManageStaff(other), other.role).toBe(false);
    // The server decides before anything is read, and asks the database for the two roles only.
    const list = between(server, "export async function listStaff", "\n}\n");
    expect(list.indexOf("requireAdmin(actor);")).toBeLessThan(list.indexOf("listRows("));
    expect(list).toContain("Query.equal(\"role\", [...STAFF_ROLES])");
    expect(routes.list).toContain("const guard = await requireCaller(request, [\"admin\"]);");
    expect(routes.list).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
    // The page itself is guarded on the server, and only the administrator has the tab.
    expect(pageGuard).toContain("await requirePage(\"/admin/staff\")");
    expect(mayOpen("admin", "/admin/staff")).toBe(true);
    for (const role of ["student", "technician", "warden", "cleaner"] as const) expect(mayOpen(role, "/admin/staff"), role).toBe(false);
    expect(tabsFor("admin").flatMap((group) => group.tabs).map((tab) => tab.href)).toContain("/admin/staff");
  });
  // Changed on purpose on 2026-12-08 (Group E): the numbers under the title also count the cleaners and the closed accounts.
  it("FR-STF-01: technicians come first, then wardens, then cleaners, by name within a role; the numbers under the title are counted from the list", () => {
    const people = [
      { name: "Vida", role: "warden" as const, onLeaveAt: null }, { name: "Tomas", role: "technician" as const, onLeaveAt: "2026-12-01T08:00:00.000Z" },
      { name: "Rasa", role: "technician" as const, onLeaveAt: null }, { name: "Jurga", role: "warden" as const, onLeaveAt: null },
    ];
    expect(sortStaff(people).map((p) => p.name)).toEqual(["Rasa", "Tomas", "Jurga", "Vida"]);
    expect(staffSummary(people)).toEqual({ total: 4, technicians: 2, wardens: 2, cleaners: 0, onLeave: 1, closed: 0 });
    expect(staffSummary([])).toEqual({ total: 0, technicians: 0, wardens: 0, cleaners: 0, onLeave: 0, closed: 0 });
    expect(page).toContain("t(\"staff.summary\", { total: summary.total, technicians: summary.technicians, wardens: summary.wardens, cleaners: summary.cleaners })");
  });
  it("FR-STF-01: a person is shown with their role and work, what they cover and their e-mail, and nothing more about them", () => {
    const person = between(server, "const person: StaffPerson = {", "};");
    for (const field of ["id:", "name:", "role,", "email:", "specialization:", "dormitoryName:", "onLeaveAt:", "openTasks:", "jobs:"]) expect(person, field).toContain(field);
    // No telephone number, no stored secret, no label of the account.
    expect(server).not.toMatch(/phoneEnc|emergencyEnc|password|labels:/);
    // A technician covers every dormitory; a warden the one they run, read from the server's own record.
    // (Since 2026-12-08 a cleaner has words of their own here: the areas given to them.)
    expect(page).toContain("p.role === \"technician\" ? t(\"staff.covers.all\") : p.role === \"cleaner\" ? t(\"staff.covers.cleaner\") : p.dormitoryName ?? t(\"staff.covers.none\")");
    expect(person).toContain("dormitoryName: wardenDormitoryId ? dormitories.get(wardenDormitoryId) ?? null : null,");
    // The columns of the prototype that this version has.
    for (const key of ["staff.col.name", "staff.col.role", "staff.col.covers", "staff.col.tasks", "staff.col.availability"]) expect(page, key).toContain(`t("${key}")`);
    expect([en["staff.col.name"], en["staff.col.role"], en["staff.col.covers"], en["staff.col.tasks"], en["staff.col.availability"]]).toEqual(["Name", "Role and work", "Covers", "Open tasks", "Availability"]);
  });
});

describe("open tasks", () => {
  const technician = { id: "t1", role: "technician" as const };
  const warden = { id: "w1", role: "warden" as const, wardenDormitoryId: "d1" };

  it("FR-STF-02: a technician's open tasks are the reports assigned to them that wait for the visit or are in progress", () => {
    expect(isOpenTaskOf(technician, { status: "assigned", assignedToId: "t1" })).toBe(true);
    expect(isOpenTaskOf(technician, { status: "in-progress", assignedToId: "t1" })).toBe(true);
    for (const status of ["open", "resolved", "closed"]) expect(isOpenTaskOf(technician, { status, assignedToId: "t1" }), status).toBe(false);
    expect(isOpenTaskOf(technician, { status: "assigned", assignedToId: "t2" })).toBe(false);
    expect(isOpenTaskOf(technician, { status: "assigned", assignedToId: null })).toBe(false);
  });
  it("FR-STF-02: a warden's open tasks are the new reports of their own dormitory that are not checked yet", () => {
    expect(isOpenTaskOf(warden, { status: "open", dormitoryId: "d1", reviewedAt: null })).toBe(true);
    expect(isOpenTaskOf(warden, { status: "open", dormitoryId: "d1", reviewedAt: "2026-12-01T08:00:00.000Z" })).toBe(false);
    expect(isOpenTaskOf(warden, { status: "open", dormitoryId: "d2", reviewedAt: null })).toBe(false);
    expect(isOpenTaskOf(warden, { status: "assigned", dormitoryId: "d1", reviewedAt: null })).toBe(false);
    // A warden without a dormitory has no tasks, also not the reports that have no dormitory stored.
    expect(isOpenTaskOf({ ...warden, wardenDormitoryId: null }, { status: "open", dormitoryId: null, reviewedAt: null })).toBe(false);
  });
  it("FR-STF-02: the server counts all open tasks and sends the five most urgent as short lines without a student", () => {
    expect(STAFF_JOBS_SHOWN).toBe(5);
    const list = between(server, "export async function listStaff", "\n}\n");
    expect(list).toContain("const tasks = reports.filter((report) => isOpenTaskOf({ id: row.$id, role, wardenDormitoryId }, report)).sort(byUrgency);");
    // Changed on purpose on 2026-12-08 (Group E, item 19): a cleaner's number is their cleaning areas; everybody else's is counted as before.
    expect(list).toContain("openTasks: role === \"cleaner\" ? (areas.get(row.$id) ?? []).length : tasks.length,");
    expect(list).toContain("jobs: tasks.slice(0, STAFF_JOBS_SHOWN).map(toJob),");
    const job = between(server, "const toJob = (report: ReportDTO): StaffJob => ({", "});");
    expect(job).not.toMatch(/student|description|photo/i);
    expect(page).toContain("{p.openTasks > p.jobs.length && <p className=\"mt-2 text-xs text-ink-2\">{t(\"staff.work.more\", { shown: STAFF_JOBS_SHOWN })}</p>}");
  });
});

describe("on leave", () => {
  it("FR-STF-03: only an administrator marks somebody as on leave, and only a warden or a technician", () => {
    expect(leaveProblem(admin, { role: "technician" })).toBeNull();
    expect(leaveProblem(admin, { role: "warden" })).toBeNull();
    for (const role of ["student", "admin", null, undefined, "cleaner"]) expect(leaveProblem(admin, { role }), String(role)).toBe("Only a warden or a technician can be marked as on leave.");
    for (const other of others) expect(leaveProblem(other, { role: "technician" }), other.role).toBe("Only an administrator can mark staff as on leave.");
    expect(leaveInputSchema.safeParse({ onLeave: true }).success).toBe(true);
    expect(leaveInputSchema.safeParse({ onLeave: false }).success).toBe(true);
    for (const bad of [{}, { onLeave: "yes" }, { onLeave: 1 }, { onLeave: null }]) expect(leaveInputSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    expect(isOnLeave({ onLeaveAt: "2026-12-01T08:00:00.000Z" })).toBe(true);
    expect(isOnLeave({ onLeaveAt: null })).toBe(false);
    expect(isOnLeave({})).toBe(false);
  });
  it("FR-STF-03: the server reads who the person is from its own records, and writes the mark, the log entry and the notice together", () => {
    const set = between(server, "export async function setLeave", "\n}\n");
    expect(set.indexOf("requireAdmin(actor);")).toBeLessThan(set.indexOf("leaveInputSchema.safeParse(body)"));
    // The role is the label on the sign-in account, and must agree with the profile row; anybody else is "not found".
    // Changed on purpose on 2026-12-08 (Group E): the same two lines now stand in one function that every change of a
    // staff account uses, and a cleaner, who is staff since then but has no leave, is still "not found" here.
    const target = between(server, "async function staffTarget", "\n}\n");
    expect(target).toContain("const role = account ? roleFromLabels(account.labels) : null;");
    expect(target).toContain("if (!row || !account || !isStaffRole(role) || row.role !== role) throw new HttpError(404, NOT_FOUND);");
    expect(set).toContain("const { row, role } = await staffTarget(staffId);");
    expect(set).toContain("if (!canHaveLeave(role)) throw new HttpError(404, NOT_FOUND);");
    expect(set.indexOf("await staffTarget(staffId)")).toBeLessThan(set.indexOf("updateRow("));
    // The same state again changes nothing and writes nothing.
    expect(set).toContain("if (!!current === onLeave) return { onLeaveAt: current };");
    const saved = between(set, "await inTransaction(async (transactionId) => {", "\n  });");
    expect(saved).toContain("await tablesDB.updateRow({ ...profiles, rowId: staffId, transactionId, data: { onLeaveAt } });");
    expect(saved).toContain("type: \"staff-leave\", outcome: \"ok\", actorId: actor.id, actorRole: actor.role, subjectId: staffId,");
    expect(saved).toContain("await notify(transactionId, staffId, leaveNotice(onLeave), at);");
    // Nothing but the leave is written to the person's row, and nothing of the request names the person or a role.
    expect(set.match(/updateRow\(/g)).toHaveLength(1);
    expect(set).not.toMatch(/body\)?\.(role|id|staffId|userId)\b/);
    expect(routes.one).toContain("const guard = await requireCaller(request, [\"admin\"]);");
    // Changed on purpose on 2026-12-08 (Group E): the route knows three more actions; anything else is still refused.
    expect(routes.one).toContain("if (action === \"leave\") return ok(await setLeave(guard.caller, id, body, request));");
    expect(routes.one).toContain("throw new HttpError(400, \"Unknown action.\");");
    expect(routes.one).not.toMatch(/export async function (GET|POST|PUT|DELETE)/);
  });
  it("FR-STF-03: the person is told, without the name of an administrator; the log says what changed", () => {
    expect(leaveNotice(true)).toMatchObject({ type: "staff-leave", title: "You were marked as on leave" });
    expect(leaveNotice(true).body).toContain("No new work is given to you.");
    expect(leaveNotice(false)).toMatchObject({ type: "staff-leave", title: "You were marked as available again" });
    for (const notice of [leaveNotice(true), leaveNotice(false)]) {
      expect(notice.body.length).toBeLessThanOrEqual(300);
      expect(`${notice.title} ${notice.body}`).not.toMatch(/Ona|administrator/i);
    }
    expect(leaveDetail(true)).toBe("Marked as on leave.");
    expect(leaveDetail(false)).toBe("Marked as available again.");
    expect(SECURITY_EVENT_TYPES).toContain("staff-leave");
    expect(SECURITY_EVENT_LABEL["staff-leave"]).toBe("Staff member marked as on leave or as available");
    expect(OWNER_VISIBLE_TYPES).not.toContain("staff-leave");
  });
  it("FR-STF-03: thirty changes of leave an hour for one administrator, and the number is in the settings file", () => {
    expect(SETTINGS.staffLeaveChangesPerHour).toBe(30);
    expect(LEAVE_CHANGES_PER_HOUR).toBe(30);
    expect(leaveLimitProblem(29)).toBeNull();
    expect(leaveLimitProblem(30)).toMatch(/At most 30 changes of leave are allowed in an hour/);
    const set = between(server, "export async function setLeave", "\n}\n");
    expect(set).toContain("Query.equal(\"type\", \"staff-leave\"), Query.equal(\"actorId\", actor.id), Query.greaterThan(\"createdAt\", since)");
    expect(set).toContain("throw new HttpError(429, over);");
    expect(set.indexOf("leaveLimitProblem(total)")).toBeLessThan(set.indexOf("await inTransaction("));
  });
  it("FR-STF-04: a technician on leave gets no new work: the server refuses the assignment, also when the page is not asked", () => {
    const onLeave = { id: "t1", onLeaveAt: "2026-12-01T08:00:00.000Z" };
    expect(assignOnLeaveProblem(onLeave, null)).toBe(ON_LEAVE_MESSAGE);
    expect(assignOnLeaveProblem(onLeave, "t2")).toBe(ON_LEAVE_MESSAGE);
    // Leaving a report with the technician it already has is not new work.
    expect(assignOnLeaveProblem(onLeave, "t1")).toBeNull();
    expect(assignOnLeaveProblem({ id: "t1", onLeaveAt: null }, null)).toBeNull();
    expect(assignOnLeaveProblem({ id: "t1" }, "t2")).toBeNull();
    const assign = between(reportsServer, "export async function assignTechnician", "\n}\n");
    expect(assign).toContain("const onLeave = assignOnLeaveProblem(profile, report.assignedToId);");
    expect(assign).toContain("if (onLeave) throw new HttpError(409, onLeave);");
    // The state is read from the technician's own profile row, never from the request.
    expect(assign.indexOf("await getProfile(technicianId)")).toBeLessThan(assign.indexOf("assignOnLeaveProblem(profile"));
    expect(profilesServer).toContain("onLeaveAt: row.role === \"warden\" || row.role === \"technician\" ? row.onLeaveAt ?? null : null,");
    // Taking a report away from somebody is always possible.
    expect(assign.indexOf("if (technicianId !== null && technicianId !== \"\") {")).toBeLessThan(assign.indexOf("assignOnLeaveProblem(profile"));
  });
  it("FR-STF-04: \"Assign to\" shows a technician on leave and does not let the administrator choose them", () => {
    // (Since 2026-12-08 the same line also carries the trades and whether the account is closed: FR-STF-06.)
    expect(queue).toContain("map((u) => ({ id: u.id, name: u.name, onLeave: !!u.onLeaveAt, trades: u.trades ?? [], closed: !!u.closedAt }))");
    expect(panel).toContain("if (tech.onLeave) return <option key={tech.id} value={tech.id} disabled={tech.id !== report.assignedToId}>{t(\"queue.assign.onLeave\", { name: tech.name })}</option>;");
    expect(en["queue.assign.onLeave"]).toBe("{name} · on leave");
  });
  it("FR-STF-03: marking somebody first asks on the page, and says what it means before \"yes\"", () => {
    // The button only opens the question.
    // Changed on purpose on 2026-12-08 (Group E): the page has four questions now, and all use the shared question
    // box (components/ConfirmAsk.tsx). What is asked, and that nothing is sent before "yes", is as before.
    expect(page).toContain("onClick={() => ask(p, \"leave\")}>{t(onLeave ? \"staff.leave.unmark\" : \"staff.leave.mark\")}</button>");
    const question = between(page, "{asking === \"leave\" && (", "\n        )}");
    expect(question).toContain("<ConfirmAsk");
    expect(question).toContain("question={t(onLeave ? \"staff.unleave.confirm\" : \"staff.leave.confirm\", { name: p.name })}");
    expect(question).toContain("onYes={() => run(async () => { await setStaffLeave(p.id, !onLeave);");
    expect(question).toContain("onNo={() => setAsking(null)}");
    expect(page.match(/setStaffLeave\(/g)).toHaveLength(1);
    const ask = between(page, "const ask = (p: StaffPerson", "\n  };");
    expect(ask).not.toMatch(/setStaffLeave|editStaff|setStaffClosed|reassignStaffWork/);
    expect(en["staff.leave.confirm.note"]).toContain("No new report can be assigned to them.");
    expect(en["staff.leave.confirm.note"]).toContain("They are told.");
    // The band of the prototype, for a person on leave, with the way to the reports queue.
    expect(page).toContain("{onLeave && (");
    expect(en["staff.leave.band"]).toContain("New reports will not be assigned to this person.");
    expect(page).toContain("<Link href=\"/admin\" className={cx(btn.secondary, \"mt-3 w-full\")}>{t(\"staff.queue\")}</Link>");
  });
});

describe("the page, the words and the database", () => {
  const own = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("staff.") || ["queue.assign.onLeave", "queue.assign.trade.hint", "queue.assign.closedAccount"].includes(key));

  it("FR-STF-05: every word of the page is in English and in the Lithuanian draft, and is used", () => {
    expect(page).toContain("useWords()");
    expect(page).not.toMatch(/>\s*[A-Z][a-z]+ [a-z]+[^<{]*</);
    // 43 before Group E of the order of 2026-12-07; 50 more came with editing, closing, trades, cleaners and giving work away.
    expect(own.length).toBe(93);
    const all = `${page}\n${panel}`;
    for (const key of own) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
      expect(all.includes(`"${key}"`), key).toBe(true);
    }
  });
  it("FR-STF-05: \"Add staff member\" opens the page that already makes staff accounts; a phone gets cards and a wide screen a panel", () => {
    expect(page).toContain("action={<Link href=\"/admin/users\" className={btn.primary}>+ {t(\"staff.add\")}</Link>}");
    expect(page).toContain("<ul className=\"space-y-3 md:hidden\">");
    expect(page).toContain("{wide && (");
    expect(page).toContain("role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"staff-person-title\"");
    // Every button takes its size from the shared button styles, which are 44 px tall, or says its own height.
    const buttons = page.split("<button ").slice(1).map((rest) => rest.slice(0, 420));
    expect(buttons.length).toBeGreaterThanOrEqual(6);
    for (const button of buttons) expect(button).toMatch(/btn\.(primary|secondary|ghost|open)|min-h-11|w-full rounded-xl border/);
  });
  it("FR-STF-05: the set-up script adds one column and changes nothing that exists", () => {
    expect(setup).toContain("date(\"onLeaveAt\"),");
    expect(setup.match(/onLeaveAt/g)).toHaveLength(1);
    // The kind of log entry needs no new column: the event log stores it as text.
    expect("staff-leave".length).toBeLessThanOrEqual(40);
  });
});
