/**
 * What the demo seed would create. Pure, and free of imports so the seed
 * script can load it with Node directly.
 *
 * Demo data is for showing the site to somebody; it is not test data (the
 * tests have their own accounts, scripts/appwrite-test-users.mjs) and it is
 * never real data. Everything here is made up, every name says so, every
 * address ends in @example.com, and every ID starts with "seed-" so demo
 * rows can always be told apart from real ones.
 *
 * To remove the seed from the project: delete this file,
 * scripts/seed-demo.mjs, its test (tests/unit/seed.test.ts) and the
 * "seed:demo" line in package.json. Nothing else depends on them.
 */

export const SEED_PREFIX = "seed-";

export type SeedAccount = {
  id: string;
  email: string;
  name: string;
  role: "student" | "technician" | "admin" | "warden";
  /** For a resident: the demo room they live in. */
  roomNumber?: string;
  /** For a technician. */
  specialization?: string;
  /** For the warden: runs the demo dormitory. */
  wardenOfDemoDormitory?: boolean;
};

export const SEED_DORMITORY = { id: "seed-dormitory", name: "SAMPLE Demo Dormitory", address: "SAMPLE address - replace with the real one" };
export const SEED_ROOM_TYPE = { id: "seed-room-type", name: "SAMPLE double room" };
export const SEED_ROOMS = [
  { id: "seed-room-101", number: "101", capacity: 2 },
  { id: "seed-room-102", number: "102", capacity: 2 },
];

export const SEED_ACCOUNTS: SeedAccount[] = [
  { id: "seed-student-1", email: "dfrmms.seed.student1@example.com", name: "Demo Student One (SAMPLE)", role: "student", roomNumber: "101" },
  { id: "seed-student-2", email: "dfrmms.seed.student2@example.com", name: "Demo Student Two (SAMPLE)", role: "student", roomNumber: "102" },
  { id: "seed-technician", email: "dfrmms.seed.technician@example.com", name: "Demo Technician (SAMPLE)", role: "technician", specialization: "SAMPLE: general repairs" },
  { id: "seed-warden", email: "dfrmms.seed.warden@example.com", name: "Demo Warden (SAMPLE)", role: "warden", wardenOfDemoDormitory: true },
];

/** One line per thing the seed would create, for the dry run. */
export function describeSeed(): string[] {
  return [
    `dormitory   ${SEED_DORMITORY.id}  "${SEED_DORMITORY.name}"`,
    `room type   ${SEED_ROOM_TYPE.id}  "${SEED_ROOM_TYPE.name}"`,
    ...SEED_ROOMS.map((room) => `room        ${room.id}  ${room.number} (${room.capacity} places)`),
    ...SEED_ACCOUNTS.map((a) => `account     ${a.id}  ${a.role.padEnd(10)} ${a.email}${a.roomNumber ? `  lives in room ${a.roomNumber}` : ""}${a.wardenOfDemoDormitory ? "  runs the demo dormitory" : ""}`),
  ];
}

export const WRITE_FLAG = "--write-to=";

/**
 * May the seed write? Only when the command names the project it is about
 * to write to, and that name is the project the settings point at. A dry
 * run (no flag) writes nothing. Returns the reason for a refusal, or null.
 */
export function writeRefusal(args: readonly string[], projectId: string | undefined): string | null {
  const flag = args.find((arg) => arg.startsWith(WRITE_FLAG));
  if (!flag) return "dry run";
  const named = flag.slice(WRITE_FLAG.length);
  if (!projectId) return "The Appwrite project ID is missing from the settings.";
  if (named !== projectId) return `The command names the project "${named}", but the settings point at "${projectId}". Nothing was written.`;
  return null;
}
