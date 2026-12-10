/**
 * The user manual: for every role the tasks, and for every task its steps.
 * Pure (no React, no server), so the rules below have unit tests.
 *
 * A step never types the name of a button, a tab or a field. It names the
 * interface text by its key (`words`), and the manual shows that text as the
 * page shows it, in the reader's language. So the manual cannot call a
 * button by a name that the page does not use, and a button that is renamed
 * is renamed in the manual too.
 *
 * The manual says only what the pages do today. It holds no telephone
 * number, no address, no price and no promise of a time.
 */
import { en, message, type MessageKey, type Messages } from "./messages/en";
import { ROLES, type Role } from "./roles";

export type ManualStep = { text: MessageKey; words?: Record<string, MessageKey> };
export type ManualTask = { id: string; title: MessageKey; steps: readonly ManualStep[] };
/** One part of the manual: the part for everybody ("start"), or the part of one role. */
export type ManualPart = { id: "start" | Role; title: MessageKey; intro: MessageKey; tasks: readonly ManualTask[] };

type Words = Record<string, MessageKey>;

/** A task whose texts are `manual.<part>.<name>.title` and `.s1`, `.s2`, … One entry of `steps` per step: its interface words, or null when it names none. */
const task = (part: string, name: string, steps: readonly (Words | null)[]): ManualTask => ({
  id: `${part}-${name}`,
  title: `manual.${part}.${name}.title` as MessageKey,
  steps: steps.map((words, i) => ({ text: `manual.${part}.${name}.s${i + 1}` as MessageKey, ...(words ? { words } : {}) })),
});

const part = (id: ManualPart["id"], tasks: readonly ManualTask[]): ManualPart => ({
  id,
  title: `manual.${id}.title` as MessageKey,
  intro: `manual.${id}.intro` as MessageKey,
  tasks,
});

export const MANUAL: readonly ManualPart[] = [
  part("start", [
    task("start", "signin", [{ button: "signin.button" }, null, null]),
    task("start", "password", [{ title: "password.title.must" }, { link: "signin.forgot" }]),
    task("start", "around", [null, { tab: "nav.notifications" }, { help: "shell.help", out: "shell.signOut" }, { profile: "nav.myProfile", more: "nav.more" }, { emergency: "emergency.title", help: "shell.help" }]),
  ]),
  part("student", [
    task("student", "report", [
      { section: "nav.faultReports", tab: "report.tab.submit" },
      { bed: "report.where.bed", room: "report.where.room", shared: "report.where.shared" },
      { title: "report.field.title", category: "report.field.category", description: "report.field.description" },
      { urgency: "report.field.urgency" },
      { question: "report.entry.question" },
      { send: "report.submit" },
      { list: "metoo.title", button: "metoo.button" },
    ]),
    task("student", "follow", [
      { section: "nav.faultReports", tab: "report.tab.mine" },
      { progress: "mine.progress", next: "report.next.title" },
      { messages: "messages.title" },
      { history: "mine.history" },
      { ask: "ask.button" },
      null,
      { photo: "repairPhoto.title" },
    ]),
    task("student", "visit", [null, { make: "visit.make" }, { allow: "visit.switch.allow" }]),
    task("student", "confirm", [{ question: "repair.title" }, { yes: "repair.yes" }, { no: "repair.no", back: "repair.sendBack" }, null]),
    task("student", "more", [
      { profile: "nav.myProfile", save: "profile.save" },
      { payments: "nav.payments" },
      { neighbour: "nav.neighbourNotices", free: "nav.freeStuff" },
      { requests: "nav.requests", send: "requests.send" },
      { payments: "nav.payments", paid: "claim.button" },
      { profile: "nav.myProfile", moving: "moveout.title", button: "moveout.button" },
      { office: "office.title", help: "shell.help" },
      { guests: "nav.guests", send: "guests.send" },
      { payments: "nav.payments", fees: "keyfees.my.title" },
      { profile: "nav.myProfile", open: "profile.incidents.open" },
    ]),
    task("student", "events", [{ tab: "nav.dormEvents", take: "dormEvents.take" }, { propose: "dormEvents.propose.send" }]),
    task("student", "documents", [{ tab: "nav.documents", read: "documents.rules.button" }, { accept: "documents.agreement.button", print: "documents.print" }, { ask: "documents.confirmation.button" }]),
    task("student", "cleaning", [{ tab: "nav.cleaning", send: "cleaningReq.complaint.send" }]),
    task("student", "fines", [{ payments: "nav.payments", appeal: "fines.appeal.button" }]),
  ]),
  part("technician", [
    task("technician", "jobs", [{ tab: "nav.workQueue" }, null, null]),
    task("technician", "start", [{ start: "job.visit.start" }, { enter: "job.visit.absent.enter" }, { absent: "job.visit.noAccess" }]),
    task("technician", "parts", [{ open: "job.parts.open", send: "job.parts.send" }, { arrived: "job.parts.arrived" }]),
    task("technician", "done", [{ note: "job.done.note" }, { mark: "job.done.mark" }, null, { title: "repairPhoto.title", add: "repairPhoto.add" }]),
    task("technician", "call", [{ call: "job.call.show" }]),
  ]),
  part("warden", [
    task("warden", "check", [{ tab: "nav.faultReports" }, null, { real: "warden.check.real", not: "warden.check.notFault" }, null, { mark: "ask.mark" }]),
    task("warden", "home", [{ tab: "nav.myDormitory" }]),
    task("warden", "guests", [{ tab: "nav.guests", approve: "guests.approve", refuse: "guests.refuse" }, { in: "guests.checkin", out: "guests.checkout" }, null]),
    task("warden", "keys", [{ tab: "nav.keys", hand: "keys.hand", take: "keys.take" }, { lost: "keys.replace" }]),
    task("warden", "incidents", [{ tab: "nav.incidents", send: "incidents.send" }, null]),
    task("warden", "events", [{ tab: "nav.dormEvents", publish: "dormEvents.publish", refuse: "dormEvents.refuse" }, { make: "dormEvents.make.send", cancel: "dormEvents.cancel" }]),
  ]),
  part("cleaner", [
    task("cleaner", "rounds", [{ tab: "nav.myRounds" }, { done: "cleaning.my.done", yes: "cleaning.my.done.yes" }]),
    task("cleaner", "couldnot", [{ could: "cleaning.my.couldNot" }, { send: "cleaning.my.couldNot.yes" }]),
    task("cleaner", "supplies", [{ tab: "nav.myRounds", title: "cleaningReq.supplies.title", send: "cleaningReq.supplies.send" }]),
  ]),
  part("admin", [
    task("admin", "queue", [{ tab: "nav.reportsQueue" }, { assign: "queue.assign" }, { close: "queue.close" }, { export: "queue.export" }, { mark: "ask.mark" }, { merge: "merge.open" }]),
    task("admin", "students", [
      { tab: "nav.students", add: "students.add" },
      { move: "student.action.move", message: "student.action.message", password: "student.action.password", suspend: "student.action.suspend" },
      null,
    ]),
    task("admin", "rooms", [
      { rooms: "nav.roomsAndResidents", add: "rooms.addRoom" },
      { staff: "nav.staff", leave: "staff.leave.mark", back: "staff.leave.unmark" },
      { users: "nav.users", more: "nav.more" },
      { staff: "nav.staff", edit: "staff.edit", assign: "queue.assign" },
      { close: "staff.account.close", give: "staff.reassign" },
    ]),
    task("admin", "notices", [
      { notices: "nav.notices", create: "notices.new", publish: "notices.publish" },
      { cleaning: "nav.cleaning", add: "cleaning.add" },
      { office: "office.edit.title", save: "office.edit.save", help: "shell.help" },
      { draft: "notices.draft.save", edit: "notices.edit", notify: "notices.notify" },
      { duty: "duty.title", save: "duty.save", page: "emergency.title", poster: "duty.poster" },
    ]),
    task("admin", "numbers", [
      { stats: "nav.statistics", export: "stats.export" },
      { payments: "nav.payments", create: "payments.create", paid: "payments.markPaid" },
      { events: "nav.securityEvents", more: "nav.more" },
      { neighbour: "nav.neighbourNotices", free: "nav.freeStuff", more: "nav.more" },
      { requests: "nav.requests", more: "nav.more", answer: "requests.answer" },
      { claim: "claim.button", payments: "nav.payments", paid: "payments.markPaid", not: "claim.admin.notReceived" },
      { moving: "moveout.admin.title", requests: "nav.requests", confirm: "moveout.admin.confirm", refuse: "moveout.admin.refuse" },
      { fees: "keyfees.office.title", payments: "nav.payments", paid: "keyfees.paid", cancel: "keyfees.cancel" },
      { stats: "nav.statistics", custom: "stats.period.custom", summary: "summary.open" },
      { apply: "apply.title", applications: "nav.applications", more: "nav.more", accept: "applications.accept", reject: "applications.reject", students: "nav.students" },
    ]),
    task("admin", "import", [{ students: "nav.students", file: "import.open", check: "import.check" }, { create: "import.create", again: "student.invite.button" }]),
    task("admin", "community", [{ more: "nav.more", events: "nav.dormEvents" }]),
    task("admin", "texts", [{ more: "nav.more", texts: "nav.dormTexts" }, { confirmations: "nav.confirmations", issue: "confirmations.issue", refuse: "confirmations.refuse" }]),
    task("admin", "cleaningReq", [{ cleaning: "nav.cleaning", done: "cleaningReq.done", refuse: "cleaningReq.refuse" }]),
    task("admin", "fines", [{ payments: "nav.payments", give: "fines.give.send" }, { keep: "fines.button.keep", lower: "fines.button.lower", cancel: "fines.button.cancel-appeal" }]),
  ]),
];

/** The roles in the order the manual shows them: as in the list of roles, with the administrator last. */
export const MANUAL_ROLES: readonly Role[] = [...ROLES.filter((role) => role !== "admin"), "admin"];

export type ShownTask = { id: string; title: string; steps: string[] };
export type ShownPart = { id: ManualPart["id"]; title: string; intro: string; tasks: ShownTask[] };

/** One step as a sentence: the interface words are put in, as the pages show them in this language. */
export function stepText(step: ManualStep, messages: Messages = en): string {
  const words = Object.fromEntries(Object.entries(step.words ?? {}).map(([name, key]) => [name, message(key, {}, messages)]));
  return message(step.text, words, messages);
}

/** The whole manual in one language, ready to show. */
export function manualIn(messages: Messages = en): ShownPart[] {
  return MANUAL.map((p) => ({
    id: p.id,
    title: message(p.title, {}, messages),
    intro: message(p.intro, {}, messages),
    tasks: p.tasks.map((t) => ({ id: t.id, title: message(t.title, {}, messages), steps: t.steps.map((step) => stepText(step, messages)) })),
  }));
}
