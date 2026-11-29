// Demo data for showing the site: a demo dormitory with two rooms, two demo
// residents, a demo technician and a demo warden. All made up; every name
// says SAMPLE or Demo, every address ends in @example.com, every ID starts
// with "seed-". The list itself is in lib/seed-plan.ts.
//
// THIS SCRIPT WRITES NOTHING UNLESS YOU NAME THE PROJECT.
//
//   npm run seed:demo
//       Dry run: shows the project the settings point at and what would be
//       created. Writes nothing.
//
//   npm run seed:demo -- --write-to=<project ID>
//       Creates what is missing in that project. The ID must be the one the
//       settings point at; otherwise nothing is written. Things that exist
//       already are left as they are. Nothing is ever changed or deleted.
//
// Do not run it against the project with real residents: the demo people
// would appear in its lists. It is meant for a separate test project.
//
// The password of the demo accounts comes from SEED_USER_PASSWORD in the
// settings file. It is never written here, because this repository is public.
import { Client, TablesDB, Users } from "node-appwrite";
import { SEED_ACCOUNTS, SEED_DORMITORY, SEED_ROOMS, SEED_ROOM_TYPE, describeSeed, writeRefusal } from "../lib/seed-plan.ts";

const { NEXT_PUBLIC_APPWRITE_ENDPOINT: endpoint, NEXT_PUBLIC_APPWRITE_PROJECT_ID: projectId, APPWRITE_API_KEY: apiKey, SEED_USER_PASSWORD: password } = process.env;

console.log(`Appwrite project: ${projectId ?? "(not set)"}`);
console.log("The demo seed would create, where missing:");
for (const line of describeSeed()) console.log(`  ${line}`);

const refusal = writeRefusal(process.argv.slice(2), projectId);
if (refusal === "dry run") {
  console.log("\nDry run. Nothing was written. To write, name the project: npm run seed:demo -- --write-to=<project ID>");
  process.exit(0);
}
if (refusal) {
  console.error(`\n${refusal}`);
  process.exit(1);
}
if (!endpoint || !apiKey || !password) {
  console.error("\nMissing settings (Appwrite endpoint, API key or SEED_USER_PASSWORD). Nothing was written.");
  process.exit(1);
}

const client = new Client().setEndpoint(endpoint).setProject(projectId).setKey(apiKey);
const users = new Users(client);
const tablesDB = new TablesDB(client);
const DATABASE_ID = "dfrmms";
const now = new Date().toISOString();
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const created = [];

/** Create a row with a fixed ID; a row that is already there is left as it is. */
async function ensureRow(tableId, rowId, data) {
  try {
    await tablesDB.createRow({ databaseId: DATABASE_ID, tableId, rowId, permissions: [], data });
    created.push(`${tableId} ${rowId}`);
  } catch (err) {
    if (err?.code !== 409) throw err;
  }
}

await ensureRow("room_types", SEED_ROOM_TYPE.id, { name: SEED_ROOM_TYPE.name, active: true, createdAt: now });
await ensureRow("dormitories", SEED_DORMITORY.id, { name: SEED_DORMITORY.name, address: SEED_DORMITORY.address, active: true, createdAt: now, updatedAt: now });
for (const room of SEED_ROOMS) {
  await ensureRow("rooms", room.id, {
    dormitoryId: SEED_DORMITORY.id, number: room.number, numberKey: room.number.trim().toLowerCase(), roomTypeId: SEED_ROOM_TYPE.id,
    capacity: room.capacity, needsReview: false, active: true, createdAt: now, updatedAt: now,
  });
}

for (const a of SEED_ACCOUNTS) {
  const exists = await users.get({ userId: a.id }).then(() => true).catch(() => false);
  if (!exists) {
    await users.create({ userId: a.id, email: a.email, password, name: a.name });
    // The role is a label on the account, set here on the server side, as the application does it.
    await users.updateLabels({ userId: a.id, labels: [a.role] });
    created.push(`account ${a.id}`);
  }
  await ensureRow("users", a.id, {
    name: a.name,
    email: a.email,
    role: a.role,
    specialization: a.specialization ?? null,
    ...(a.wardenOfDemoDormitory ? { wardenDormitoryId: SEED_DORMITORY.id } : {}),
    createdAt: now,
  });
  if (a.role === "student" && a.roomNumber) {
    const room = SEED_ROOMS.find((r) => r.number === a.roomNumber);
    await ensureRow("allocations", `seed-alloc-${a.id.slice("seed-".length)}`, {
      residentId: a.id, roomId: room.id, dormitoryId: SEED_DORMITORY.id, startDate: today, status: "active", createdById: "seed-demo", createdAt: now, updatedAt: now,
    });
  }
}

console.log(created.length ? `\nCreated ${created.length}:` : "\nEverything existed already. Nothing was created.");
for (const line of created) console.log(`  ${line}`);
