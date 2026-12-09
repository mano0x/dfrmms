// Which real details of the dormitory are still not entered (item 27 of
// the order of 2026-12-07; FR-SET-02).
//
//   npm run details:check        the live project (.env.local)
//   npm run tp:details           the test project (.env.test.local)
//
// READ-ONLY: the script lists three tables (dormitories, room types, rooms)
// and prints one line per detail: entered or not, and on which page it is
// typed. It has no call that creates, changes or removes anything.
//
// It prints the names of dormitories and room types, and nothing about a
// person. A telephone number is never printed: only "entered" or not.
import { Client, Query, TablesDB } from "node-appwrite";
import { describeDetails, detailLines, openSettings } from "../lib/details.ts";
import { SETTINGS, UNCONFIRMED_SETTINGS } from "../lib/settings.ts";

const DB = "dfrmms";

export async function readDetails() {
  const { NEXT_PUBLIC_APPWRITE_ENDPOINT: endpoint, NEXT_PUBLIC_APPWRITE_PROJECT_ID: projectId, APPWRITE_API_KEY: apiKey } = process.env;
  if (!endpoint || !projectId || !apiKey) throw new Error("Missing Appwrite settings (endpoint, project ID or key).");
  const db = new TablesDB(new Client().setEndpoint(endpoint).setProject(projectId).setKey(apiKey));
  const all = async (tableId) => {
    const rows = [];
    for (let cursor = null; ; ) {
      const page = (await db.listRows({ databaseId: DB, tableId, queries: [Query.limit(100), ...(cursor ? [Query.cursorAfter(cursor)] : [])] })).rows;
      rows.push(...page);
      if (page.length < 100) return rows;
      cursor = page[page.length - 1].$id;
    }
  };
  const [dormitories, roomTypes, rooms] = await Promise.all([all("dormitories"), all("room_types"), all("rooms")]);
  return { projectId, lines: detailLines({ dormitories, roomTypes, rooms, settings: openSettings(SETTINGS, UNCONFIRMED_SETTINGS) }) };
}

// Run directly:  node --env-file=.env.local scripts/details-check.mjs
if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/details-check.mjs")) {
  const { projectId, lines } = await readDetails();
  console.log(`Appwrite project ${projectId} (read only)\n`);
  console.log(describeDetails(lines));
}
