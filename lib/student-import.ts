/**
 * Adding students from a file, and the invitation e-mail (Group G of the
 * owner's order of 2026-12-07, item 30; FR-UX-13, FR-UX-16). Pure (no
 * Appwrite, no Next.js, no React) so every rule can be unit tested. Module
 * document: docs/student-import.md.
 *
 * The file is a CSV file with a first line of column names: name, email,
 * studentNumber, university, dormitory, room, bed, startDate. A comma or a
 * semicolon separates the columns (a spreadsheet program in Lithuanian
 * writes semicolons). At most 200 students in one file.
 *
 * The server checks every line with the rules of "Add student" and shows
 * what will be made and what is wrong, before anything is saved. Then the
 * students are made a few at a time, each with an invitation in place of a
 * typed password: the account gets a random password that nobody sees, and
 * Appwrite's own e-mail sends a link to set a password (the e-mail of
 * "Forgot your password?"; no paid service, decision D13).
 */
import { z } from "zod";

export const IMPORT_MAX_ROWS = 200;
export const IMPORT_MAX_CHARS = 100_000;
/** How many students one request makes: few enough to finish well inside the time a server function may take. */
export const IMPORT_CHUNK = 5;
/** How many runs that make students one administrator starts in any 60 minutes. */
export const IMPORT_RUNS_PER_HOUR = 60;
/** How many invitations one administrator sends again in any 60 minutes. */
export const INVITES_PER_HOUR = 50;

/** The columns, and the names a person may give them in the first line. */
export const IMPORT_COLUMNS = ["name", "email", "studentNumber", "university", "dormitory", "room", "bed", "startDate"] as const;
export type ImportColumn = (typeof IMPORT_COLUMNS)[number];
const ALIASES: Record<string, ImportColumn> = {
  name: "name", "full name": "name", "first name and surname": "name",
  email: "email", "e-mail": "email", "email address": "email",
  studentnumber: "studentNumber", "student number": "studentNumber", "student id": "studentNumber", studentid: "studentNumber",
  university: "university",
  dormitory: "dormitory",
  room: "room", "room number": "room",
  bed: "bed",
  startdate: "startDate", "start date": "startDate", "first day": "startDate", "move-in day": "startDate",
};
/** The columns a file must have. */
export const REQUIRED_COLUMNS: readonly ImportColumn[] = ["name", "email", "studentNumber", "dormitory", "room"];

/** What the page sends: the text of the file, and the lines to make now (none: only check). */
export const importInputSchema = z.object({
  csv: z.string({ message: "Choose a file." }).min(1, "The file is empty.").max(IMPORT_MAX_CHARS, `The file is too large: at most ${IMPORT_MAX_CHARS} characters.`),
  create: z.array(z.number().int().min(2).max(IMPORT_MAX_ROWS + 1)).max(IMPORT_CHUNK, `At most ${IMPORT_CHUNK} lines are made in one step.`).optional(),
}).strict();

/** The cells of a CSV text: quotes keep separators and line breaks inside a cell, and "" is one quote. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const separator = firstLine.includes(";") && !firstLine.includes(",") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === "\"" && clean[i + 1] === "\"") { cell += "\""; i++; }
      else if (c === "\"") quoted = false;
      else cell += c;
    } else if (c === "\"") quoted = true;
    else if (c === separator) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length > 0) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((value) => value.trim())).filter((r) => r.some((value) => value !== ""));
}

/** One line of the file, by column. `line` is the line number a person sees in a spreadsheet (the first line is the names). */
export type ImportRow = { line: number } & Record<ImportColumn, string>;

/** The lines of a file, or the problem with the file as a whole. */
export function rowsFromCsv(text: string): { rows: ImportRow[] } | { problem: string } {
  const table = parseCsv(text);
  if (table.length === 0) return { problem: "The file is empty." };
  const header = table[0].map((name) => ALIASES[name.trim().toLowerCase()] ?? null);
  const missing = REQUIRED_COLUMNS.filter((column) => !header.includes(column));
  if (missing.length) return { problem: `The first line must name the columns. Missing: ${missing.join(", ")}.` };
  const body = table.slice(1);
  if (body.length === 0) return { problem: "The file has no student after the first line." };
  if (body.length > IMPORT_MAX_ROWS) return { problem: `A file can have at most ${IMPORT_MAX_ROWS} students. This one has ${body.length}.` };
  const rows = body.map((cells, i) => {
    const row = { line: i + 2 } as ImportRow;
    for (const column of IMPORT_COLUMNS) row[column] = "";
    header.forEach((column, j) => {
      if (column) row[column] = cells[j] ?? "";
    });
    return row;
  });
  return { rows };
}

/** Lines of the file that name the same e-mail address or the same student ID as an earlier line. */
export function duplicatesIn(rows: readonly ImportRow[]): Map<number, string> {
  const seenEmail = new Map<string, number>();
  const seenNumber = new Map<string, number>();
  const problems = new Map<number, string>();
  for (const row of rows) {
    const email = row.email.trim().toLowerCase();
    const number = row.studentNumber.trim().toUpperCase();
    if (email && seenEmail.has(email)) problems.set(row.line, `The same e-mail address as line ${seenEmail.get(email)}.`);
    else if (number && seenNumber.has(number)) problems.set(row.line, `The same student ID as line ${seenNumber.get(number)}.`);
    if (email && !seenEmail.has(email)) seenEmail.set(email, row.line);
    if (number && !seenNumber.has(number)) seenNumber.set(number, row.line);
  }
  return problems;
}

/** One line of the check, as the page shows it. No account ID. */
export type ImportLine = { line: number; name: string; email: string; place: string; problems: string[]; created?: boolean };
export type ImportCheck = { lines: ImportLine[]; ready: number; wrong: number };

export const importedDetail = (made: number, failed: number): string => `Students added from a file: ${made} made, ${failed} not made. Each got an invitation e-mail.`;
export const invitationDetail = "Invitation e-mail to set a password sent.";
