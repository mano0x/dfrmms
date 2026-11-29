// Gives the rooms that exist already their beds (Phase 2 of the upgrade).
//
// New rooms get their beds from the application when they are added. Rooms
// that were there before Phase 2 have none; this script creates them: one
// bed for each place of the room, lettered A, B, C and so on. It only
// creates beds that are missing. It never changes or deletes a room, a bed
// or a resident's allocation, and it gives no resident a bed: the
// administrator chooses each bed by hand on the Rooms page (decision D58).
//
//   npm run beds:create
//       Dry run: shows the project and, room by room, the beds that would
//       be created. Writes nothing.
//
//   npm run beds:create -- --write-to=<project ID>
//       Creates the missing beds in that project. The ID must be the one the
//       settings point at; otherwise nothing is written. Running it again
//       creates nothing twice.
import { Client, Query, TablesDB } from "node-appwrite";
import { bedIdOf, planBeds } from "../lib/bed-plan.ts";
import { writeRefusal } from "../lib/seed-plan.ts";

const { NEXT_PUBLIC_APPWRITE_ENDPOINT: endpoint, NEXT_PUBLIC_APPWRITE_PROJECT_ID: projectId, APPWRITE_API_KEY: apiKey } = process.env;
if (!endpoint || !projectId || !apiKey) {
  console.error("Missing Appwrite settings. Nothing was read or written.");
  process.exit(1);
}
const client = new Client().setEndpoint(endpoint).setProject(projectId).setKey(apiKey);
const tablesDB = new TablesDB(client);
const DATABASE_ID = "dfrmms";

async function all(tableId) {
  const rows = [];
  for (let cursor = null; ; ) {
    const page = await tablesDB.listRows({ databaseId: DATABASE_ID, tableId, queries: [Query.limit(100), ...(cursor ? [Query.cursorAfter(cursor)] : [])] });
    rows.push(...page.rows);
    if (page.rows.length < 100) return rows;
    cursor = page.rows[page.rows.length - 1].$id;
  }
}

const [rooms, dormitories, allocations] = await Promise.all([all("rooms"), all("dormitories"), all("allocations")]);
// Before the database step of Phase 2 there is no table of beds: every bed is then missing.
const beds = await all("beds").catch((err) => {
  if (err?.code === 404) return [];
  throw err;
});
const dormitoryName = new Map(dormitories.map((d) => [d.$id, d.name]));
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const livingIn = (roomId) => allocations.filter((a) => a.roomId === roomId && a.status === "active" && a.startDate <= today && (!a.endDate || a.endDate >= today)).length;

const work = rooms
  .map((room) => ({
    room,
    place: `${dormitoryName.get(room.dormitoryId) ?? "?"}, room ${room.number}`,
    plan: planBeds(Number(room.capacity), beds.filter((b) => b.roomId === room.$id).map((b) => ({ letter: b.letter, active: b.active !== false }))),
  }))
  .sort((a, b) => a.place.localeCompare(b.place, undefined, { numeric: true }));

console.log(`Appwrite project: ${projectId}`);
console.log(`Rooms: ${rooms.length}. Beds that exist: ${beds.length}.`);
let toCreate = 0;
for (const { room, place, plan } of work) {
  toCreate += plan.create.length;
  const residents = livingIn(room.$id);
  const facts = `${room.capacity} place${Number(room.capacity) === 1 ? "" : "s"}, ${residents} resident${residents === 1 ? "" : "s"} today${room.active === false ? ", not in use" : ""}`;
  const todo = plan.create.length ? `create bed${plan.create.length === 1 ? "" : "s"} ${plan.create.join(", ")}` : "nothing to create";
  const other = plan.reactivate.length || plan.retire.length ? "  (its beds do not match its places: open the room on the Rooms page and save it)" : "";
  console.log(`  ${place.padEnd(28)} ${facts.padEnd(34)} ${todo}${other}`);
}
console.log(`Beds to create: ${toCreate}. No resident is given a bed by this script.`);

const refusal = writeRefusal(process.argv.slice(2), projectId);
if (refusal === "dry run") {
  console.log("\nDry run. Nothing was written. To create the beds, name the project: npm run beds:create -- --write-to=<project ID>");
  process.exit(0);
}
if (refusal) {
  console.error(`\n${refusal}`);
  process.exit(1);
}

let created = 0;
const at = new Date().toISOString();
for (const { room, plan } of work) {
  for (const letter of plan.create) {
    try {
      await tablesDB.createRow({
        databaseId: DATABASE_ID, tableId: "beds", rowId: bedIdOf(room.$id, letter), permissions: [],
        data: { roomId: room.$id, dormitoryId: room.dormitoryId, letter, blocked: false, active: true, createdAt: at, updatedAt: at },
      });
      created++;
    } catch (err) {
      // A bed that is there already is left as it is.
      if (err?.code !== 409) throw err;
    }
  }
}
console.log(`\nCreated ${created} bed${created === 1 ? "" : "s"}.`);
