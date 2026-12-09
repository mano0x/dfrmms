import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import { en } from "../../lib/messages/en";
import { SECURITY_EVENT_LABEL, SECURITY_EVENT_TYPES } from "../../lib/security-events";
import { SETTINGS } from "../../lib/settings";
import {
  CLOSED_ACCOUNT_MESSAGE, ON_LEAVE_MESSAGE, STAFF_CHANGES_PER_HOUR, STAFF_CHANGE_EVENTS, STAFF_CHANGE_TARGET, TRADE_VALUES, WARDEN_NEEDS_DORMITORY_MESSAGE, WRONG_TRADE_MESSAGE,
  areasNotice, assignTradeProblem, canHaveLeave, changedParts, closeWorkProblem, editedFields, fitsTrade, isOpenTaskOf, offeredTechnicians, parseTrades, reassignDetail,
  reassignProblem, reassignSchema, sortStaff, splitByTrade, staffChangeProblem, staffCloseSchema, staffEditDetail, staffEditNotice, staffEditSchema, staffLimitProblem, staffSummary,
  tradesText,
} from "../../lib/staff";

/**
 * Group E of the order of 2026-12-07, items 15, 17 and 19 (docs/staff.md):
 * the trades of a technician and what "Assign to" offers; editing a staff
 * account; closing it and opening it again; the cleaners in the list; and
 * giving all open work of one person to another. Requirements FR-STF-06 to
 * FR-STF-10. Decisions D102 to D104.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/staff.ts");
const reportsServer = read("lib/server/reports.ts");
const profilesServer = read("lib/server/profiles.ts");
const route = read("app/api/staff/[id]/route.ts");
const page = read("app/admin/staff/screen.tsx");
const panel = read("components/QueueReport.tsx");
const setup = read("scripts/appwrite-setup.mjs");

const admin: Actor = { id: "a1", name: "Ona Admin", role: "admin" };
const others: Actor[] = [
  { id: "t1", name: "Tomas Technician", role: "technician" }, { id: "s1", name: "Asta Student", role: "student" },
  { id: "w1", name: "Vida Warden", role: "warden", dormitoryId: "d1" }, { id: "c1", name: "Kostas Cleaner", role: "cleaner" },
];

describe("the trades of a technician", () => {
  it("FR-STF-06: a trade is a category of fault; what is stored is read back as known names only, each once", () => {
    expect([...TRADE_VALUES]).toEqual([...SETTINGS.faultCategories]);
    expect(parseTrades("plumbing,electrical")).toEqual(["electrical", "plumbing"]);
    expect(parseTrades(" plumbing , plumbing ,roofing,")).toEqual(["plumbing"]);
    for (const empty of [null, undefined, "", " , "]) expect(parseTrades(empty), String(empty)).toEqual([]);
    expect(tradesText(["plumbing", "electrical", "plumbing"])).toBe("electrical,plumbing");
    expect(tradesText([])).toBeNull();
    expect(tradesText(["roofing"])).toBeNull();
    // Every trade together fits the column of the database.
    expect(tradesText([...TRADE_VALUES])!.length).toBeLessThanOrEqual(120);
    expect(setup).toContain("text(\"trades\", 120),");
  });
  it("FR-STF-06: a technician with no trade repairs every kind; with trades, only those kinds", () => {
    for (const none of [null, undefined, []]) expect(fitsTrade(none, "plumbing")).toBe(true);
    expect(fitsTrade(["plumbing"], "plumbing")).toBe(true);
    expect(fitsTrade(["plumbing"], "electrical")).toBe(false);
  });
  it("FR-STF-06: \"Assign to\" offers the technicians of the right trade with an open account, and always the one the report has", () => {
    const technicians = [
      { id: "t1", trades: ["plumbing"] }, { id: "t2", trades: ["electrical"] }, { id: "t3", trades: [] }, { id: "t4", trades: ["plumbing"], closed: true }, { id: "t5" },
    ];
    expect(offeredTechnicians(technicians, "plumbing", null).map((t) => t.id)).toEqual(["t1", "t3", "t5"]);
    expect(offeredTechnicians(technicians, "electrical", null).map((t) => t.id)).toEqual(["t2", "t3", "t5"]);
    // The technician who has the job stays in the list, whatever their trade and their account.
    expect(offeredTechnicians(technicians, "electrical", "t1").map((t) => t.id)).toEqual(["t1", "t2", "t3", "t5"]);
    expect(offeredTechnicians(technicians, "electrical", "t4").map((t) => t.id)).toEqual(["t2", "t3", "t4", "t5"]);
    expect(panel).toContain("const offered = offeredTechnicians(technicians, report.category, report.assignedToId);");
    expect(panel).toContain("{offered.map((tech) => {");
    expect(panel).not.toContain("{technicians.map((tech) => {");
    // The page says that somebody is not offered, and where the trades are set.
    expect(panel).toContain("{notOffered > 0 && report.status !== \"closed\" && <p className=\"mt-2 text-xs text-muted\">{t(\"queue.assign.trade.hint\", { count: notOffered })}</p>}");
    expect(en["queue.assign.trade.hint"]).toContain("Only technicians who repair this kind of fault are offered.");
  });
  it("FR-STF-06: the server refuses a technician of the wrong trade and a closed account, also when the page is not asked", () => {
    expect(assignTradeProblem({ id: "t1", trades: ["plumbing"] }, "electrical", null)).toBe(WRONG_TRADE_MESSAGE);
    expect(assignTradeProblem({ id: "t1", trades: ["plumbing"] }, "plumbing", null)).toBeNull();
    expect(assignTradeProblem({ id: "t1", trades: [] }, "electrical", "t2")).toBeNull();
    expect(assignTradeProblem({ id: "t1", trades: [], closedAt: "2026-12-08T08:00:00.000Z" }, "electrical", null)).toBe(CLOSED_ACCOUNT_MESSAGE);
    // Leaving a report with the technician it already has is not refused.
    expect(assignTradeProblem({ id: "t1", trades: ["plumbing"], closedAt: "2026-12-08T08:00:00.000Z" }, "electrical", "t1")).toBeNull();
    const assign = between(reportsServer, "export async function assignTechnician", "\n}\n");
    expect(assign).toContain("const wrongPerson = assignTradeProblem(profile, report.category, report.assignedToId);");
    expect(assign).toContain("if (wrongPerson) throw new HttpError(409, wrongPerson);");
    // The trades and the state of the account are read from the technician's own profile row, never from the request.
    expect(assign.indexOf("await getProfile(technicianId)")).toBeLessThan(assign.indexOf("assignTradeProblem(profile"));
    expect(profilesServer).toContain("trades: row.role === \"technician\" ? parseTrades(row.trades) : [],");
    expect(profilesServer).toContain("closedAt: row.suspendedAt ?? null,");
  });
});

describe("editing a staff account", () => {
  it("FR-STF-07: only an administrator edits, only a technician, a warden or a cleaner, and never the own account", () => {
    for (const role of ["technician", "warden", "cleaner"]) expect(staffChangeProblem(admin, { id: "x1", role }), role).toBeNull();
    for (const role of ["student", "admin", null, undefined]) expect(staffChangeProblem(admin, { id: "x1", role }), String(role)).toBe("Only the account of a technician, a warden or a cleaner can be changed here.");
    for (const other of others) expect(staffChangeProblem(other, { id: "x1", role: "technician" }), other.role).toBe("Only an administrator can change a staff account.");
    expect(staffChangeProblem({ ...admin, id: "x1" }, { id: "x1", role: "technician" })).toBe("You cannot change your own account here.");
  });
  it("FR-STF-07: the name has two to eighty characters, the dormitory is an identifier, the trades come from the list", () => {
    expect(staffEditSchema.safeParse({ name: "  Rasa Remontaite  " })).toMatchObject({ success: true, data: { name: "Rasa Remontaite", dormitoryId: null, trades: [] } });
    expect(staffEditSchema.safeParse({ name: "Rasa", dormitoryId: "d1", trades: ["plumbing"] })).toMatchObject({ success: true, data: { dormitoryId: "d1", trades: ["plumbing"] } });
    expect(staffEditSchema.safeParse({ name: "Rasa", dormitoryId: null, trades: null })).toMatchObject({ success: true, data: { dormitoryId: null, trades: [] } });
    for (const bad of [{}, { name: "R" }, { name: "x".repeat(81) }, { name: 5 }, { name: "Rasa", dormitoryId: "no such/one" }, { name: "Rasa", dormitoryId: "" }, { name: "Rasa", trades: ["roofing"] }, { name: "Rasa", trades: "plumbing" }, { name: "Rasa", trades: Array(TRADE_VALUES.length + 1).fill("plumbing") }])
      expect(staffEditSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 60)).toBe(false);
  });
  it("FR-STF-07: only what belongs to the role is written: a dormitory for a warden, trades for a technician, a name for everybody", () => {
    const input = { name: "Rasa", dormitoryId: "d2", trades: ["plumbing", "electrical"] };
    expect(editedFields("warden", input)).toEqual({ name: "Rasa", wardenDormitoryId: "d2" });
    expect(editedFields("technician", input)).toEqual({ name: "Rasa", trades: "electrical,plumbing" });
    expect(editedFields("cleaner", input)).toEqual({ name: "Rasa" });
    // Nothing else can be reached through an edit: not the role, not the e-mail address, not the leave.
    for (const role of ["warden", "technician", "cleaner"] as const) for (const key of Object.keys(editedFields(role, input))) expect(["name", "wardenDormitoryId", "trades"], key).toContain(key);
    const edit = between(server, "export async function editStaff", "\n}\n");
    expect(edit).toContain("await tablesDB.updateRow({ ...profiles, rowId: staffId, transactionId, data: after });");
    expect(edit).not.toMatch(/updateLabels|updateEmail|updatePassword/);
    // A warden always keeps a dormitory, and it must be one of the server's own list.
    expect(edit).toContain("if (!input.dormitoryId) throw new HttpError(400, WARDEN_NEEDS_DORMITORY_MESSAGE);");
    expect(edit).toContain("if (!(await usableDormitory(input.dormitoryId))) throw new HttpError(400, \"Choose a dormitory from the list.\");");
    expect(WARDEN_NEEDS_DORMITORY_MESSAGE).toBe("Choose the dormitory this warden runs.");
  });
  it("FR-STF-07: the log and the notice name the parts that changed, never a value and never the administrator", () => {
    const before = { name: "Rasa", wardenDormitoryId: "d1", trades: "plumbing" };
    expect(changedParts(before, { name: "Rasa" })).toEqual([]);
    expect(changedParts(before, { name: "Rasa R." })).toEqual(["name"]);
    expect(changedParts(before, { name: "Rasa", wardenDormitoryId: "d2" })).toEqual(["dormitory"]);
    expect(changedParts(before, { name: "Rasa R.", trades: null })).toEqual(["name", "trades"]);
    expect(changedParts({ name: "Rasa", trades: null }, { name: "Rasa", trades: null })).toEqual([]);
    expect(staffEditDetail(["name", "trades"])).toBe("Staff account edited: name, trades.");
    const notice = staffEditNotice(["name", "dormitory"]);
    expect(notice).toMatchObject({ type: "account-changed", title: "The dormitory office changed your account" });
    expect(notice.body).toBe("Changed: name, dormitory. If something is wrong, tell the dormitory office.");
    expect(`${notice.title} ${notice.body}`).not.toMatch(/Ona|administrator/i);
  });
  it("FR-STF-07: the server decides who the person is, writes the record, the log entry and the notice together, and puts the name back if that fails", () => {
    const edit = between(server, "export async function editStaff", "\n}\n");
    expect(edit.indexOf("requireAdmin(actor);")).toBeLessThan(edit.indexOf("staffEditSchema.safeParse(body)"));
    expect(edit.indexOf("await staffTarget(staffId)")).toBeLessThan(edit.indexOf("users.updateName("));
    expect(edit).toContain("const problem = staffChangeProblem(actor, { id: staffId, role });");
    // An edit that changes nothing writes nothing.
    expect(edit).toContain("if (parts.length === 0) return { changed: [] };");
    expect(edit.indexOf("if (parts.length === 0) return { changed: [] };")).toBeLessThan(edit.indexOf("await underLimit(actor, request);"));
    const saved = between(edit, "await inTransaction(async (transactionId) => {", "\n    });");
    expect(saved).toContain("type: \"account-changed\", outcome: \"ok\", actorId: actor.id, actorRole: actor.role, subjectId: staffId, targetType: STAFF_CHANGE_TARGET, targetId: staffId, detail: staffEditDetail(parts)");
    expect(saved).toContain("await notify(transactionId, staffId, staffEditNotice(parts), at);");
    expect(edit).toContain("if (parts.includes(\"name\")) await users.updateName({ userId: staffId, name: before.name }).catch(() => {});");
    // The route is for administrators, and nothing of the request names a role.
    expect(route).toContain("const guard = await requireCaller(request, [\"admin\"]);");
    expect(route).toContain("if (action === \"edit\") return ok(await editStaff(guard.caller, id, rest, request));");
    expect(edit).not.toMatch(/input\.(role|email|id|userId)\b/);
  });
  it("FR-STF-07: thirty changes of staff accounts an hour for one administrator, counted apart from the Students page", () => {
    expect(SETTINGS.staffAccountChangesPerHour).toBe(30);
    expect(STAFF_CHANGES_PER_HOUR).toBe(30);
    expect(staffLimitProblem(29)).toBeNull();
    expect(staffLimitProblem(30)).toMatch(/At most 30 changes of staff accounts are allowed in an hour/);
    expect(STAFF_CHANGE_TARGET).toBe("staff-account");
    expect([...STAFF_CHANGE_EVENTS]).toEqual(["account-changed", "account-suspended", "account-reactivated", "work-reassigned"]);
    for (const type of STAFF_CHANGE_EVENTS) expect(SECURITY_EVENT_TYPES, type).toContain(type);
    const limit = between(server, "async function underLimit", "\n}\n");
    expect(limit).toContain("Query.equal(\"targetType\", STAFF_CHANGE_TARGET), Query.equal(\"actorId\", actor.id), Query.equal(\"outcome\", \"ok\"), Query.greaterThan(\"createdAt\", since)");
    expect(limit).toContain("throw new HttpError(429, over);");
    // Each of the three changes asks the limit before it writes.
    for (const name of ["editStaff", "setStaffClosed", "reassignWork"]) {
      const body = between(server, `export async function ${name}`, "\n}\n");
      expect(body, name).toContain("await underLimit(actor, request);");
      expect(body.indexOf("await underLimit(actor, request);"), name).toBeLessThan(body.search(/inTransaction\(|users\.updateStatus\(|oneAtATime\(/));
    }
  });
  it("FR-STF-07: the page asks before it saves, and sends only the fields of the person's role", () => {
    expect(page).toContain("onClick={() => ask(p, \"edit\")}>{t(\"staff.edit\")}</button>");
    const question = between(page, "{asking === \"edit\" && (", "\n        )}");
    expect(question).toContain("question={t(\"staff.edit.confirm\", { name: p.name })}");
    expect(question).toContain("await editStaff(p.id, { name: name.trim(), dormitoryId: p.role === \"warden\" ? dormitoryId || null : null, trades: p.role === \"technician\" ? trades : [] });");
    expect(page.match(/editStaff\(/g)).toHaveLength(1);
    expect(en["staff.edit.note"]).toBe("The person is told which parts changed. The role and the e-mail address cannot be changed here.");
  });
});

describe("closing a staff account and opening it again", () => {
  it("FR-STF-08: closing needs a reason of three to two hundred characters; opening again needs none", () => {
    expect(staffCloseSchema.safeParse({ closed: true, reason: "Left the faculty" }).success).toBe(true);
    expect(staffCloseSchema.safeParse({ closed: false }).success).toBe(true);
    expect(staffCloseSchema.safeParse({ closed: false, reason: null }).success).toBe(true);
    for (const bad of [{}, { closed: "yes" }, { closed: true }, { closed: true, reason: "no" }, { closed: true, reason: "   " }, { closed: true, reason: "x".repeat(201) }])
      expect(staffCloseSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 60)).toBe(false);
  });
  it("FR-STF-08: a technician with unfinished jobs and a cleaner with areas keep the account until the work is given away", () => {
    expect(closeWorkProblem("technician", 0)).toBeNull();
    expect(closeWorkProblem("technician", 1)).toBe("This technician still has 1 unfinished job. Give them to somebody else first.");
    expect(closeWorkProblem("technician", 3)).toBe("This technician still has 3 unfinished jobs. Give them to somebody else first.");
    expect(closeWorkProblem("cleaner", 2)).toBe("This cleaner still has 2 cleaning areas. Give them to somebody else first.");
    // A warden has no work of their own: the new reports of the dormitory wait for the office.
    expect(closeWorkProblem("warden", 5)).toBeNull();
    const close = between(server, "export async function setStaffClosed", "\n}\n");
    expect(close).toContain("const blocked = closeWorkProblem(role, work);");
    expect(close).toContain("if (blocked) throw new HttpError(409, blocked);");
    expect(close.indexOf("closeWorkProblem(role, work)")).toBeLessThan(close.indexOf("users.updateStatus("));
  });
  it("FR-STF-08: a closed account cannot sign in and loses its sessions; nothing is deleted; the record and the log are written together", () => {
    const close = between(server, "export async function setStaffClosed", "\n}\n");
    expect(close.indexOf("requireAdmin(actor);")).toBeLessThan(close.indexOf("staffCloseSchema.safeParse(body)"));
    expect(close).toContain("const problem = staffChangeProblem(actor, { id: staffId, role });");
    // The same state again changes nothing and writes nothing.
    expect(close).toContain("if (!!current === closed) return { closedAt: current };");
    expect(close).toContain("await users.updateStatus({ userId: staffId, status: !closed });");
    expect(close).toContain("if (closed) await users.deleteSessions({ userId: staffId }).catch(() => {});");
    const saved = between(close, "await inTransaction(async (transactionId) => {", "\n    });");
    expect(saved).toContain("data: closed ? { suspendedAt: at, suspendedById: actor.id, suspendedReason: reason ?? null } : { suspendedAt: null, suspendedById: null, suspendedReason: null },");
    expect(saved).toContain("type: closed ? \"account-suspended\" : \"account-reactivated\", outcome: \"ok\", actorId: actor.id, actorRole: actor.role, subjectId: staffId,");
    // Should the record fail, the sign-in account goes back to what it was.
    expect(close).toContain("await users.updateStatus({ userId: staffId, status: closed }).catch(() => {});");
    // No row and no account is deleted anywhere in the staff code.
    expect(server).not.toMatch(/deleteRow|users\.delete\(/);
    expect(route).toContain("if (action === \"close\") return ok(await setStaffClosed(guard.caller, id, rest, request));");
  });
  it("FR-STF-08: the page shows a closed account, asks before closing with the reason, and asks before opening again", () => {
    expect(staffSummary([{ role: "technician", closedAt: "2026-12-08T08:00:00.000Z" }, { role: "cleaner", closedAt: null }])).toMatchObject({ total: 2, closed: 1 });
    expect(page).toContain("onClick={() => ask(p, \"close\")}>{t(closed ? \"staff.account.reopen\" : \"staff.account.close\")}</button>");
    const question = between(page, "{asking === \"close\" && (closed ? (", "\n        ))}");
    expect(question).toContain("question={t(\"staff.reopen.confirm\", { name: p.name })}");
    expect(question).toContain("question={t(\"staff.close.confirm\", { name: p.name })}");
    expect(question).toContain("disabled={reason.trim().length < 3}");
    expect(page.match(/setStaffClosed\(/g)).toHaveLength(2);
    expect(en["staff.close.note"]).toBe("They are signed out and cannot sign in any more. Nothing is deleted, and you can open the account again.");
    // A closed account is not marked as on leave: the button is not there.
    expect(page).toContain("{canHaveLeave(p.role) && !closed && <button");
  });
});

describe("the cleaners in the list", () => {
  it("FR-STF-09: a cleaner is staff, comes after the wardens, has no leave and no reports of their own", () => {
    expect(sortStaff([{ name: "Kostas", role: "cleaner" as const }, { name: "Vida", role: "warden" as const }, { name: "Rasa", role: "technician" as const }]).map((p) => p.name)).toEqual(["Rasa", "Vida", "Kostas"]);
    expect(canHaveLeave("cleaner")).toBe(false);
    for (const role of ["technician", "warden"]) expect(canHaveLeave(role), role).toBe(true);
    for (const status of ["open", "assigned", "in-progress"]) expect(isOpenTaskOf({ id: "c1", role: "cleaner" }, { status, assignedToId: "c1", dormitoryId: "d1" }), status).toBe(false);
    expect(staffSummary([{ role: "cleaner" }, { role: "cleaner" }, { role: "warden" }])).toEqual({ total: 3, technicians: 0, wardens: 1, cleaners: 2, onLeave: 0, closed: 0 });
  });
  it("FR-STF-09: a cleaner's number is the cleaning areas in use that are theirs, counted by the server", () => {
    const areas = between(server, "async function areasByCleaner", "\n}\n");
    expect(areas).toContain("queries: [Query.isNull(\"removedAt\"), Query.limit(500)]");
    expect(areas).toContain("if (!row.cleanerId || row.removedAt) continue;");
    const list = between(server, "export async function listStaff", "\n}\n");
    expect(list).toContain("openTasks: role === \"cleaner\" ? (areas.get(row.$id) ?? []).length : tasks.length,");
    expect(list).toContain("onLeaveAt: canHaveLeave(role) ? ((row.onLeaveAt as string | null) ?? null) : null,");
    expect(page).toContain("p.role === \"cleaner\" ? t(\"staff.role.cleaner.work\")");
    expect(page).toContain("<Link href=\"/admin/cleaning\" className={cx(btn.secondary, \"mt-3 w-full\")}>{t(\"staff.cleaning\")}</Link>");
    expect(en["staff.tasks.hint"]).toBe("For a cleaner the number is the cleaning areas given to them.");
  });
});

describe("all open work to somebody else", () => {
  const technician = { id: "t1", role: "technician" };
  const cleaner = { id: "c1", role: "cleaner" };

  it("FR-STF-10: only an administrator, only the work of a technician or a cleaner, only to another open account of the same role that is not on leave", () => {
    expect(reassignProblem(admin, technician, { id: "t2", role: "technician" })).toBeNull();
    expect(reassignProblem(admin, cleaner, { id: "c2", role: "cleaner" })).toBeNull();
    for (const other of others) expect(reassignProblem(other, technician, { id: "t2", role: "technician" }), other.role).toBe("Only an administrator can give work to somebody else.");
    expect(reassignProblem(admin, { id: "w1", role: "warden" }, { id: "w2", role: "warden" })).toBe("Only the work of a technician or a cleaner can be given to somebody else in one step.");
    expect(reassignProblem(admin, technician, null)).toBe("Choose a technician from the list.");
    expect(reassignProblem(admin, technician, { id: "c1", role: "cleaner" })).toBe("Choose a technician from the list.");
    expect(reassignProblem(admin, cleaner, { id: "t1", role: "technician" })).toBe("Choose a cleaner from the list.");
    expect(reassignProblem(admin, technician, { id: "t1", role: "technician" })).toBe("Choose another person.");
    expect(reassignProblem(admin, technician, { id: "t2", role: "technician", closedAt: "2026-12-08T08:00:00.000Z" })).toBe(CLOSED_ACCOUNT_MESSAGE);
    expect(reassignProblem(admin, technician, { id: "t2", role: "technician", onLeaveAt: "2026-12-08T08:00:00.000Z" })).toBe(ON_LEAVE_MESSAGE);
    expect(reassignSchema.safeParse({ toId: "t2" }).success).toBe(true);
    for (const bad of [{}, { toId: "" }, { toId: 5 }, { toId: "no such/one" }, { toId: "x".repeat(37) }]) expect(reassignSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
  it("FR-STF-10: a job goes to the other technician only if they repair that kind of fault; the rest stay", () => {
    const jobs = [{ id: "r1", category: "plumbing" }, { id: "r2", category: "electrical" }, { id: "r3", category: "plumbing" }];
    expect(splitByTrade(jobs, ["plumbing"])).toEqual({ move: [jobs[0], jobs[2]], stay: [jobs[1]] });
    expect(splitByTrade(jobs, [])).toEqual({ move: jobs, stay: [] });
    expect(splitByTrade(jobs, null)).toEqual({ move: jobs, stay: [] });
    expect(splitByTrade([], ["plumbing"])).toEqual({ move: [], stay: [] });
  });
  it("FR-STF-10: each job of a technician moves exactly as when it is assigned by hand, one person's work at a time", () => {
    const give = between(server, "export async function reassignWork", "\n}\n");
    expect(give.indexOf("requireAdmin(actor);")).toBeLessThan(give.indexOf("reassignSchema.safeParse(body)"));
    // Both people are read from the server's own records.
    expect(give).toContain("const from = await staffTarget(fromId);");
    expect(give).toContain("const to = await staffTarget(toId).catch(() => null);");
    expect(give).toContain("return oneAtATime(\"staff-reassign\", fromId, async () => {");
    expect(give).toContain("const { move, stay } = splitByTrade(await openJobsOf(fromId), parseTrades(to.row.trades as string | null));");
    expect(give).toContain("await assignTechnician(actor, job.id, toId);");
    // The jobs are the unfinished ones that are theirs, read by the server.
    expect(server).toContain("reportsWhere([Query.equal(\"assignedToId\", technicianId), Query.equal(\"status\", [\"assigned\", \"in-progress\"])]);");
    expect(route).toContain("if (action === \"reassign\") return ok(await reassignWork(guard.caller, id, rest, request));");
  });
  it("FR-STF-10: the areas of a cleaner move in one transaction, with the log entry and one notice for the cleaner who gets them", () => {
    const give = between(server, "export async function reassignWork", "\n}\n");
    const saved = between(give, "await inTransaction(async (transactionId) => {", "\n    });");
    expect(saved).toContain("for (const areaId of areas) await adminServices().tablesDB.updateRow({ ...areaTable, rowId: areaId, transactionId, data: { cleanerId: toId, updatedAt: at } });");
    expect(saved).toContain("await log(areas.length, 0, transactionId);");
    expect(saved).toContain("await notify(transactionId, toId, areasNotice(areas.length), at);");
    // Nothing to move writes nothing.
    expect(give).toContain("if (areas.length === 0) return { moved: 0, stayed: 0 };");
    expect(areasNotice(1)).toMatchObject({ type: "work-reassigned", title: "You were given the areas of a colleague", link: "/cleaner" });
    expect(areasNotice(1).body).toBe("The dormitory office gave you 1 cleaning area of another cleaner. Open My rounds.");
    expect(areasNotice(4).body).toContain("4 cleaning areas");
    expect(`${areasNotice(2).title} ${areasNotice(2).body}`).not.toMatch(/Ona|Kostas|administrator/i);
  });
  it("FR-STF-10: the log says how many moved and how many stayed, never a name", () => {
    expect(reassignDetail("technician", 3, 1)).toBe("Jobs given to another technician: 3. Stayed because of the trade: 1.");
    expect(reassignDetail("cleaner", 4, 0)).toBe("Cleaning areas given to another cleaner: 4.");
    expect(SECURITY_EVENT_TYPES).toContain("work-reassigned");
    expect(SECURITY_EVENT_LABEL["work-reassigned"]).toBeTruthy();
    const give = between(server, "export async function reassignWork", "\n}\n");
    expect(give).toContain("type: \"work-reassigned\", outcome: \"ok\", actorId: actor.id, actorRole: actor.role, subjectId: fromId, targetType: STAFF_CHANGE_TARGET, targetId: fromId,");
  });
  it("FR-STF-10: the page offers only people who can take the work, asks first, and says how many moved and stayed", () => {
    expect(page).toContain("const receivers = (p: StaffPerson) => people.filter((other) => other.role === p.role && other.id !== p.id && !other.closedAt && !isOnLeave(other));");
    expect(page).toContain("{p.role !== \"warden\" && p.openTasks > 0 && <button");
    const question = between(page, "{asking === \"reassign\" && (", "\n        )}");
    expect(question).toContain("question={t(p.role === \"cleaner\" ? \"staff.reassign.confirm.cleaner\" : \"staff.reassign.confirm.technician\", { name: p.name })}");
    expect(question).toContain("disabled={!toId}");
    expect(question).toContain("const { moved, stayed } = await reassignStaffWork(p.id, toId);");
    expect(page.match(/reassignStaffWork\(/g)).toHaveLength(1);
    expect(en["staff.reassign.note.technician"]).toContain("A job of a kind the other technician does not repair stays.");
    expect(en["staff.done.reassign.stayed"]).toBe("Moved: {moved}. Stayed, because the other technician does not repair that kind of fault: {stayed}.");
  });
});
