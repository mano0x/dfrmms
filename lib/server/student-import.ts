/**
 * Adding students from a file on the server (lib/student-import.ts). Server
 * only.
 *
 * The same request checks a file and, when it names lines to make, makes
 * those students: at most five in one request, each with the code of "Add
 * student" (createStudent) and an invitation e-mail. Before anything is
 * made, every line is checked against the server's own records: the
 * dormitory and the room by name, the bed by letter, and the e-mail address
 * and the student ID against the students that exist and against the other
 * lines of the file. Administrators only.
 */
import { Query } from "node-appwrite";
import { adminServices } from "../appwrite/server";
import { DATABASE_ID, TABLES } from "../appwrite/config";
import type { Actor } from "../access";
import { firstError } from "../maintenance";
import { canManageStudents, invitedStudentSchema, placementProblem } from "../students";
import {
  IMPORT_RUNS_PER_HOUR, duplicatesIn, importInputSchema, importedDetail, rowsFromCsv,
  type ImportCheck, type ImportLine, type ImportRow,
} from "../student-import";
import { allRows } from "./dormitory-people";
import { recordEvent } from "./events";
import { HttpError } from "./http";
import { oneAtATime } from "./limiter";
import { createStudent } from "./students";

const eventTable = { databaseId: DATABASE_ID, tableId: TABLES.securityEvents };
const lower = (value: unknown) => String(value ?? "").trim().toLowerCase();

/** The values of one column that already exist among the profiles, read in groups of 100. */
async function existing(column: "email" | "studentNumber", values: readonly string[]): Promise<Set<string>> {
  const found = new Set<string>();
  const wanted = [...new Set(values.filter(Boolean))];
  for (let i = 0; i < wanted.length; i += 100) {
    const { rows } = await adminServices().tablesDB.listRows({ databaseId: DATABASE_ID, tableId: TABLES.users, queries: [Query.equal(column, wanted.slice(i, i + 100)), Query.limit(100)] });
    for (const row of rows) found.add(column === "email" ? lower(row.email) : String(row.studentNumber ?? "").toUpperCase());
  }
  return found;
}

/** Check a file and, with `create`, make the students of those lines. Body: { csv, create? }. */
export async function importStudents(actor: Actor, body: unknown, request?: Request): Promise<ImportCheck> {
  if (!canManageStudents(actor)) throw new HttpError(403, "You do not have permission to do this.");
  const parsed = importInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstError(parsed));
  const read = rowsFromCsv(parsed.data.csv);
  if ("problem" in read) throw new HttpError(400, read.problem);
  const create = parsed.data.create ?? [];

  const [dormitories, rooms, beds, emails, numbers] = await Promise.all([
    allRows(TABLES.dormitories, []),
    allRows(TABLES.rooms, []),
    allRows(TABLES.beds, []),
    existing("email", read.rows.map((r) => r.email.trim().toLowerCase())),
    existing("studentNumber", read.rows.map((r) => r.studentNumber.trim().toUpperCase())),
  ]);
  const dormitoryByName = new Map(dormitories.filter((d) => d.active !== false).map((d) => [lower(d.name), d]));
  const duplicates = duplicatesIn(read.rows);

  /** One line, checked: what would be sent to "Add student", or what is wrong. */
  const check = (row: ImportRow): { line: ImportLine; input: Record<string, unknown> | null } => {
    const problems: string[] = [];
    const dormitory = dormitoryByName.get(lower(row.dormitory));
    if (!dormitory) problems.push(`No dormitory in use is called "${row.dormitory}".`);
    const room = dormitory ? rooms.find((r) => r.dormitoryId === dormitory.$id && r.numberKey === lower(row.room) && r.active !== false) : undefined;
    if (dormitory && !room) problems.push(`${dormitory.name} has no room "${row.room}".`);
    const bed = room && row.bed ? beds.find((b) => b.roomId === room.$id && lower(b.letter) === lower(row.bed) && b.active !== false) : undefined;
    if (room && row.bed && !bed) problems.push(`Room ${row.room} has no bed "${row.bed}".`);
    const input = {
      name: row.name, email: row.email, studentNumber: row.studentNumber, university: row.university || null,
      roomId: room?.$id ?? null, bedId: bed?.$id ?? null, startDate: row.startDate || null, invite: true as const,
    };
    const valid = invitedStudentSchema.safeParse(input);
    if (!valid.success) for (const issue of valid.error.issues) problems.push(issue.message);
    const placement = placementProblem(input);
    if (placement && room) problems.push(placement);
    const duplicate = duplicates.get(row.line);
    if (duplicate) problems.push(duplicate);
    if (emails.has(row.email.trim().toLowerCase())) problems.push("An account with this e-mail address already exists.");
    if (numbers.has(row.studentNumber.trim().toUpperCase())) problems.push("A student with this student ID already exists.");
    const place = [dormitory?.name ?? row.dormitory, row.room, row.bed].filter(Boolean).join(" · ");
    return { line: { line: row.line, name: row.name, email: row.email, place, problems: [...new Set(problems)] }, input: problems.length ? null : input };
  };
  const checked = read.rows.map(check);

  if (create.length > 0) {
    await oneAtATime("student-import", actor.id, async () => {
      const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const { total } = await adminServices().tablesDB.listRows({ ...eventTable, queries: [Query.equal("type", "students-imported"), Query.equal("actorId", actor.id), Query.greaterThan("createdAt", since), Query.limit(1)] });
      if (total >= IMPORT_RUNS_PER_HOUR) {
        await recordEvent({ type: "rate-limited", outcome: "refused", actorId: actor.id, actorRole: actor.role, targetType: "student-import", detail: `Hourly limit of ${IMPORT_RUNS_PER_HOUR} import steps reached.` }, request);
        throw new HttpError(429, `At most ${IMPORT_RUNS_PER_HOUR} import steps can be run in an hour. Please try again later.`);
      }
      let made = 0;
      let failed = 0;
      for (const number of create) {
        const one = checked.find((c) => c.line.line === number);
        if (!one) continue;
        if (!one.input) {
          failed++;
          continue;
        }
        try {
          // The code of "Add student": the same checks, the same limits, the room, the log and the invitation.
          await createStudent(actor, one.input, request);
          one.line.created = true;
          made++;
        } catch (err) {
          one.line.problems.push(err instanceof HttpError ? err.message : "Could not create the student. Please try again.");
          failed++;
        }
      }
      await recordEvent({ type: "students-imported", outcome: failed ? "failed" : "ok", actorId: actor.id, actorRole: actor.role, targetType: "student-import", detail: importedDetail(made, failed) }, request);
    });
  }
  const lines = checked.map((c) => c.line);
  return { lines, ready: lines.filter((l) => l.problems.length === 0 && !l.created).length, wrong: lines.filter((l) => l.problems.length > 0).length };
}
