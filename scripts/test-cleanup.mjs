// Safety net for the API tests: removes what the tests may have left behind.
//
// Each test file removes its own rows when it ends. But when the test
// program itself stops half-way (it has crashed several times on a bad
// connection), that removal never runs, and rows of test accounts stay in
// the project. On a project that real people use, an administrator then
// sees them. This script runs after every API test run, also a failed one
// (scripts/run-api-tests.mjs), and can be run on its own:
//
//   npm run test:cleanup
//
// Since Group D (2026-12-08) it also removes the guest visits, key events,
// key fees, incidents and replies that belong to a test account.
//
// It only touches data of the test accounts (IDs starting with "test-"):
// their fault reports with history and visit codes, the notifications sent
// to them, and the photos they uploaded. It prints how many it removed and
// never prints content. Nothing of any other account is read or changed.
//
// Since Phase 3 the tests also make students of their own (made-up people
// whose e-mail address starts with "dfrmms.stutest." and ends with
// "@example.com", an address nobody can own). The script removes such a
// sign-in account with its profile, stays, staff notes and notifications.
// It looks for them among the sign-in accounts themselves, so an account
// whose profile is already gone is found too.
import { Client, Query, Storage, TablesDB, Users } from "node-appwrite";

const DB = "dfrmms";
const TEST_ACCOUNTS = [
  "test-admin", "test-tech1", "test-tech2", "test-student1", "test-student2", "test-student3", "test-student4", "test-lockout",
  "test-roomless1", "test-roomless2", "test-roomless3", "test-roomless4", "test-warden",
];
const BUCKETS = ["dormitory-fault-photos", "free-item-photos"];
/** A made-up student of the tests, by its e-mail address. No real address can match both ends. */
export const isMadeUpStudent = (email) => typeof email === "string" && email.startsWith("dfrmms.stutest.") && email.endsWith("@example.com");

export async function cleanUpAfterTests() {
  const client = new Client()
    .setEndpoint(process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT)
    .setProject(process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID)
    .setKey(process.env.APPWRITE_API_KEY);
  const db = new TablesDB(client);
  const storage = new Storage(client);
  const accounts = new Users(client);
  const removed = { reports: 0, history: 0, messages: 0, joins: 0, visitCodes: 0, notifications: 0, photos: 0, students: 0, wardenWork: 0 };
  const drop = (tableId, rowId) => db.deleteRow({ databaseId: DB, tableId, rowId }).then(() => true, () => false);

  // At most ten rounds of a hundred per kind; a healthy run leaves nothing.
  for (let round = 0; round < 10; round++) {
    const { rows } = await db.listRows({ databaseId: DB, tableId: "fault_reports", queries: [Query.equal("studentId", TEST_ACCOUNTS), Query.limit(100)] });
    if (!rows.length) break;
    for (const report of rows) {
      const history = await db.listRows({ databaseId: DB, tableId: "status_log", queries: [Query.equal("reportId", report.$id), Query.limit(500)] });
      for (const entry of history.rows) if (await drop("status_log", entry.$id)) removed.history++;
      // The messages about a test report (Phase 4, Step B). A project without that table yet has none.
      const messages = await db.listRows({ databaseId: DB, tableId: "report_messages", queries: [Query.equal("reportId", report.$id), Query.limit(500)] }).catch(() => ({ rows: [] }));
      for (const entry of messages.rows) if (await drop("report_messages", entry.$id)) removed.messages++;
      // The students who joined a test report with "Me too" (Phase 4, Step C).
      const joins = await db.listRows({ databaseId: DB, tableId: "report_followers", queries: [Query.equal("reportId", report.$id), Query.limit(500)] }).catch(() => ({ rows: [] }));
      for (const entry of joins.rows) if (await drop("report_followers", entry.$id)) removed.joins++;
      if (await drop("visit_codes", report.$id)) removed.visitCodes++;
      if (report.photoFileId) await storage.deleteFile({ bucketId: BUCKETS[0], fileId: report.photoFileId }).then(() => removed.photos++, () => {});
      if (await drop("fault_reports", report.$id)) removed.reports++;
    }
  }
  // Joins that a test account made (or that a test wrote for it) and that no test report above carried away.
  for (let round = 0; round < 10; round++) {
    const { rows } = await db.listRows({ databaseId: DB, tableId: "report_followers", queries: [Query.equal("followerId", TEST_ACCOUNTS), Query.limit(100)] }).catch(() => ({ rows: [] }));
    if (!rows.length) break;
    for (const row of rows) if (await drop("report_followers", row.$id)) removed.joins++;
  }
  for (let round = 0; round < 10; round++) {
    const { rows } = await db.listRows({ databaseId: DB, tableId: "notifications", queries: [Query.equal("userId", TEST_ACCOUNTS), Query.limit(100)] });
    if (!rows.length) break;
    for (const row of rows) if (await drop("notifications", row.$id)) removed.notifications++;
  }
  // The warden's work of Group D: rows whose student, host or writer is a test account. A project without these tables yet has none.
  for (const [tableId, column] of [["guest_visits", "hostId"], ["key_events", "studentId"], ["key_fees", "studentId"], ["incident_replies", "studentId"], ["incidents", "createdById"]]) {
    for (let round = 0; round < 10; round++) {
      const { rows } = await db.listRows({ databaseId: DB, tableId, queries: [Query.equal(column, TEST_ACCOUNTS), Query.limit(100)] }).catch(() => ({ rows: [] }));
      if (!rows.length) break;
      for (const row of rows) if (await drop(tableId, row.$id)) removed.wardenWork++;
    }
  }
  for (const bucketId of BUCKETS) {
    const { files } = await storage.listFiles({ bucketId, queries: [Query.startsWith("name", "test-"), Query.limit(100)] });
    for (const file of files) await storage.deleteFile({ bucketId, fileId: file.$id }).then(() => removed.photos++, () => {});
  }

  // The made-up students of the tests: every sign-in account is looked at, page by page, and only the e-mail address decides.
  const madeUp = [];
  for (let offset = 0; offset < 5000; offset += 100) {
    const page = await accounts.list({ queries: [Query.limit(100), Query.offset(offset)] });
    madeUp.push(...page.users.filter((user) => isMadeUpStudent(user.email)).map((user) => user.$id));
    if (page.users.length < 100) break;
  }
  for (const id of madeUp) {
    for (const [tableId, column] of [["allocations", "residentId"], ["staff_notes", "studentId"], ["notifications", "userId"], ["move_out_requests", "studentId"], ["guest_visits", "hostId"], ["key_events", "studentId"], ["key_fees", "studentId"], ["incident_replies", "studentId"]]) {
      const { rows } = await db.listRows({ databaseId: DB, tableId, queries: [Query.equal(column, id), Query.limit(100)] });
      for (const row of rows) await drop(tableId, row.$id);
    }
    await drop("users", id);
    // Counted only when the account is really gone.
    if (await accounts.delete({ userId: id }).then(() => true, () => false)) removed.students++;
  }
  return removed;
}

export function describeCleanUp(removed) {
  const total = Object.values(removed).reduce((sum, n) => sum + n, 0);
  if (!total) return "Test clean-up: nothing was left behind.";
  return `Test clean-up: removed what the tests left behind: ${removed.reports} reports, ${removed.history} history rows, ${removed.messages} messages, ${removed.joins} joins, ${removed.visitCodes} visit codes, ${removed.notifications} notifications, ${removed.photos} photos, ${removed.students} made-up students, ${removed.wardenWork} rows of guests, keys and incidents (test accounts only).`;
}

// Run directly:  node --env-file=.env.local scripts/test-cleanup.mjs
if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/test-cleanup.mjs")) {
  console.log(describeCleanUp(await cleanUpAfterTests()));
}
