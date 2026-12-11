import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Actor } from "../../lib/access";
import {
  COMMUNITY_ROLES, ROLE_ACTIONS, ROLE_ASKS_PER_MONTH, ROLE_DECISIONS_PER_HOUR, ROLE_REASON_MAX, ROLE_REASON_MIN, ROLE_STATUSES, askLimitProblem, askProblem, askedDetail, canAskRole,
  canDecideRoles, decidedDetail, decisionLimitProblem, decisionNotice, decisionProblem, publishesAtOnce, roleAskSchema, roleDecisionSchema, statusAfter,
} from "../../lib/community-roles";
import { organiserDetail } from "../../lib/dorm-events";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { ru } from "../../lib/messages/ru";
import { SECURITY_EVENT_TYPES } from "../../lib/security-events";

/**
 * The "partly" rows of 11 December 2026 (docs/partly-plan.md), item 3:
 * community roles (docs/community-roles.md). Requirements FR-P-01 to
 * FR-P-04. Decisions D7 and D130.
 */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const server = read("lib/server/community-roles.ts");
const events = read("lib/server/dorm-events.ts");
const routes = { list: read("app/api/community-roles/route.ts"), mine: read("app/api/community-roles/mine/route.ts"), one: read("app/api/community-roles/[id]/route.ts") };
const component = read("components/CommunityRoles.tsx");
const setup = read("scripts/appwrite-setup.mjs");

const student: Actor = { id: "s1", name: "Asta Student", role: "student" };
const admin: Actor = { id: "a1", name: "Ona Admin", role: "admin" };
const staff: Actor[] = [
  { id: "t1", name: "Tomas Technician", role: "technician" }, { id: "w1", name: "Vida Warden", role: "warden", dormitoryId: "d1" }, { id: "c1", name: "Kostas Cleaner", role: "cleaner" },
];

describe("asking for a community role", () => {
  it("FR-P-01: a student asks for one of three roles; the request holds the role and nothing else", () => {
    expect(COMMUNITY_ROLES).toEqual(["event-organiser", "floor-representative", "council-member"]);
    expect(ROLE_STATUSES).toEqual(["asked", "approved", "refused", "ended"]);
    for (const role of COMMUNITY_ROLES) expect(roleAskSchema.safeParse({ role }).success, role).toBe(true);
    for (const bad of [{}, { role: "admin" }, { role: "warden" }, { role: "" }, { role: ["event-organiser"] }, { role: "event-organiser", status: "approved" }, { role: "event-organiser", studentId: "s2" }]) {
      expect(roleAskSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
    expect(canAskRole(student)).toBe(true);
    for (const other of [admin, ...staff]) expect(canAskRole(other), other.role).toBe(false);
  });
  it("FR-P-01: one request per role at a time, none for a role already held; after a refusal or an ending the student may ask again", () => {
    expect(askProblem("event-organiser", [])).toBeNull();
    expect(askProblem("event-organiser", [{ role: "event-organiser", status: "asked" }])).toBe("You have already asked for this role. Please wait for the answer.");
    expect(askProblem("event-organiser", [{ role: "event-organiser", status: "approved" }])).toBe("You already have this role.");
    expect(askProblem("event-organiser", [{ role: "event-organiser", status: "refused" }, { role: "event-organiser", status: "ended" }])).toBeNull();
    // Another role is another matter.
    expect(askProblem("council-member", [{ role: "event-organiser", status: "approved" }])).toBeNull();
  });
  it("FR-P-01, SEC-13: at most three requests in thirty days, counted under a lock for the student", () => {
    expect(ROLE_ASKS_PER_MONTH).toBe(3);
    expect(askLimitProblem(2)).toBeNull();
    expect(askLimitProblem(3)).toBe("At most 3 requests for a role can be sent in 30 days. Please try again later.");
    const ask = between(server, "export async function askCommunityRole", "\n}\n");
    expect(ask).toContain("return oneAtATime(\"community-role\", actor.id, async () => {");
    expect(ask).toContain("type: \"rate-limited\", outcome: \"refused\"");
    expect(ask).toContain("throw new HttpError(429, over);");
  });
  it("FR-P-01: who asks comes from the session, and a student without a room in a dormitory cannot ask", () => {
    const ask = between(server, "export async function askCommunityRole", "\n}\n");
    expect(ask).toContain("if (!canAskRole(actor)) throw new HttpError(403, NO_PERMISSION);");
    expect(ask).toContain("data: { studentId: actor.id, role, status: \"asked\", createdAt: at }");
    expect(ask).toContain("if (!(await residenceFor(actor.id))) throw new HttpError(409,");
    // The request, its line in the log and the notifications to the administrators are one transaction.
    const transaction = ask.slice(ask.indexOf("await inTransaction("));
    for (const part of ["tablesDB.createRow(", "type: \"community-role-asked\"", "await notify(transactionId, adminId,"]) expect(transaction, part).toContain(part);
    expect(routes.list).toContain("const guard = await requireCaller(request, [\"student\"]);");
    expect(routes.mine).toContain("const guard = await requireCaller(request, [\"student\"]);");
  });
});

describe("the administrator's answer", () => {
  it("FR-P-02: only an administrator decides; a refusal and an ending need a reason, an approval has none", () => {
    expect(canDecideRoles(admin)).toBe(true);
    for (const other of [student, ...staff]) expect(canDecideRoles(other), other.role).toBe(false);
    expect(ROLE_ACTIONS).toEqual(["approve", "refuse", "end"]);
    expect([ROLE_REASON_MIN, ROLE_REASON_MAX]).toEqual([10, 300]);
    expect(roleDecisionSchema.safeParse({ action: "approve" }).success).toBe(true);
    expect(roleDecisionSchema.safeParse({ action: "refuse", reason: "The council has no free seat this year." }).success).toBe(true);
    expect(roleDecisionSchema.safeParse({ action: "end", reason: "The student asked to step down." }).success).toBe(true);
    for (const bad of [{}, { action: "delete" }, { action: "refuse" }, { action: "refuse", reason: "no" }, { action: "end", reason: "         x" }, { action: "end", reason: "x".repeat(301) }, { action: "approve", reason: "A reason nobody asked for." }, { action: "approve", status: "approved" }]) {
      expect(roleDecisionSchema.safeParse(bad).success, JSON.stringify(bad).slice(0, 40)).toBe(false);
    }
    expect(routes.one).toContain("const guard = await requireCaller(request, [\"admin\"]);");
    expect(between(server, "export async function decideCommunityRole", "\n}\n")).toContain("if (!canDecideRoles(actor)) throw new HttpError(403, NO_PERMISSION);");
  });
  it("FR-P-02: a request is answered once, and only a role that is held can be ended", () => {
    expect(decisionProblem("asked", "approve")).toBeNull();
    expect(decisionProblem("asked", "refuse")).toBeNull();
    expect(decisionProblem("approved", "end")).toBeNull();
    for (const status of ["approved", "refused", "ended"] as const) {
      expect(decisionProblem(status, "approve"), status).toBe("This request is already answered.");
      expect(decisionProblem(status, "refuse"), status).toBe("This request is already answered.");
    }
    for (const status of ["asked", "refused", "ended"] as const) expect(decisionProblem(status, "end"), status).toBe("Only a role that is held can be ended.");
    expect([statusAfter("approve"), statusAfter("refuse"), statusAfter("end")]).toEqual(["approved", "refused", "ended"]);
    expect(ROLE_DECISIONS_PER_HOUR).toBe(60);
    expect(decisionLimitProblem(59)).toBeNull();
    expect(decisionLimitProblem(60)).toContain("At most 60 decisions");
  });
  it("FR-P-02: nothing is deleted: the decision, its line in the log and the notice to the student are one transaction under a lock", () => {
    const decide = between(server, "export async function decideCommunityRole", "\n}\n");
    expect(decide).toContain("return oneAtATime(\"community-role-decision\", id, async () => {");
    expect(decide).toContain("if (!row) throw new HttpError(404, NOT_FOUND);");
    expect(decide).toContain("if (problem) throw new HttpError(409, problem);");
    const transaction = decide.slice(decide.indexOf("await inTransaction("));
    for (const part of ["tablesDB.updateRow(", "type: \"community-role-decided\"", "subjectId: asked.studentId", "await notify(transactionId, asked.studentId, decisionNotice(asked.role, decision.action), at);"]) expect(transaction, part).toContain(part);
    expect(server).not.toMatch(/deleteRow|deleteRows/);
    // The log names the role, never a person; the notice does not carry the reason.
    expect(askedDetail("council-member")).toBe("Asked for the community role \"council member\".");
    expect(decidedDetail("event-organiser", "end")).toBe("Community role \"event organiser\" ended.");
    expect(decisionNotice("floor-representative", "refuse")).toEqual({ type: "community-role-decided", title: "Your request for a community role was refused", body: "Floor representative. Open My profile to read more.", link: "/student/profile" });
    expect(SECURITY_EVENT_TYPES).toContain("community-role-asked");
    expect(SECURITY_EVENT_TYPES).toContain("community-role-decided");
  });
});

describe("what a role allows", () => {
  it("FR-P-03: the events of an approved event organiser are published at once; every other state and role changes nothing", () => {
    expect(publishesAtOnce([{ role: "event-organiser", status: "approved" }])).toBe(true);
    for (const status of ["asked", "refused", "ended"]) expect(publishesAtOnce([{ role: "event-organiser", status }]), status).toBe(false);
    expect(publishesAtOnce([{ role: "floor-representative", status: "approved" }, { role: "council-member", status: "approved" }])).toBe(false);
    expect(publishesAtOnce([])).toBe(false);
    const propose = between(events, "export async function proposeEvent", "\n}\n");
    expect(propose).toContain("const organiser = await isEventOrganiser(actor.id);");
    expect(propose).toContain("...(organiser ? { status: \"published\", decidedAt: at, decidedById: actor.id } : {}),");
    expect(propose).toContain("return { id, status: organiser ? \"published\" : \"proposed\" };");
    // The daily limit of proposals and the rule of the own dormitory hold for an organiser too: both come before.
    expect(propose.indexOf("proposalLimitProblem(total)")).toBeLessThan(propose.indexOf("isEventOrganiser(actor.id)"));
    expect(propose.indexOf("residenceFor(actor.id)")).toBeLessThan(propose.indexOf("isEventOrganiser(actor.id)"));
    // The warden and the administrators are told, so they can cancel it.
    expect(propose).toContain("title: \"An event organiser published an event\"");
    expect(organiserDetail("2026-12-20")).toBe("Event proposed for 2026-12-20 and published at once: the student is an event organiser.");
  });
  it("FR-P-03: whether a student is an organiser is read from the table of roles on the server, never from a request", () => {
    const organiser = between(server, "export async function isEventOrganiser", "\n}\n");
    expect(organiser).toContain("return publishesAtOnce(await rolesOf(studentId));");
    const own = between(server, "async function rolesOf", "\n}\n");
    expect(own).toContain("Query.equal(\"studentId\", studentId)");
    expect(own).toContain(".filter((r) => r.studentId === studentId)");
    // A stored value the system does not know gives nothing.
    expect(server).toContain("(ROLE_STATUSES as readonly string[]).includes(row.status) ? (row.status as RoleStatus) : \"ended\"");
  });
  it("FR-P-04: a community role is not a role of the system: the account stays a student, and no list sends an account ID", () => {
    // Nothing here touches the labels of an account or the role on the profile.
    expect(server).not.toMatch(/labels|updateLabels|users\.update|role: "admin"|TABLES\.users/);
    const view = between(server, "const view = (r: Stored)", ";\n");
    expect(view).not.toContain("studentId");
    const office = between(server, "export async function officeCommunityRoles", "\n}\n");
    expect(office).toContain("if (!canDecideRoles(actor)) throw new HttpError(403, NO_PERMISSION);");
    expect(office).toContain("student: names.get(r.studentId) ?? null");
    expect(between(server, "export async function myCommunityRoles", "\n}\n")).toContain("(await rolesOf(actor.id)).slice(0, 20).map(view)");
    // The table grants no permissions, and the set-up script has it.
    expect(server).toContain("permissions: []");
    expect(setup).toContain("community_roles");
  });
  it("FR-P-04: the student sees their roles on \"My profile\"; a change is made only after a question", () => {
    expect(read("app/student/profile/screen.tsx")).toContain("<MyCommunityRoles />");
    expect(read("app/admin/student-events/screen.tsx")).toContain("<OfficeCommunityRoles />");
    expect(component.match(/<ConfirmAsk/g)).toHaveLength(2);
    expect(component).toContain("disabled={needsReason && reason.trim().length < ROLE_REASON_MIN}");
    // What a role allows is said before the student asks.
    expect(component).toContain("hint={role ? t(`roles.allows.${role}`) : t(\"roles.ask.hint\")}");
    expect(en["roles.allows.floor-representative"]).toBe("Shown on your profile. It allows nothing extra in the system.");
  });
  it("FR-LO-01: every text of the roles is there in English, Lithuanian and Russian, with the same placeholders, and is used", () => {
    const keys = (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith("roles."));
    expect(keys).toHaveLength(44);
    for (const key of keys) {
      expect(lt[key], key).toBeTruthy();
      expect(ru[key], key).toBeTruthy();
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
      expect(placeholdersOf(ru[key]), key).toEqual(placeholdersOf(en[key]));
    }
    for (const prefix of ["roles.role.", "roles.status.", "roles.allows.", "roles.confirm.", "roles.note.", "roles.yes.", "roles.done."]) expect(component, prefix).toContain(`\`${prefix}\${`);
    for (const key of keys.filter((k) => !/^roles\.(role|status|allows|confirm|note|yes|done)\./.test(k))) expect(component.includes(`"${key}"`), key).toBe(true);
  });
});
