import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOCATION_VALUES, NO_BED, bedOf, bedProblem, isSharedArea, placeLabel, placeShort, storedBed, storedLocation } from "../../lib/fault-location";
import { CATEGORY_VALUES, CLASSIFICATION_VALUES, MAX_PHOTO_BYTES, reportInputSchema } from "../../lib/maintenance";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { placeLine } from "../../lib/queue-words";
import {
  EMERGENCY_NUMBER, URGENCY_ORDER, asksAboutEntry, callLink, emptyReportForm, reportFormProblem, reportRequest, responseHours, showsEmergencyWarning, studentCounts,
  type ReportFormValues,
} from "../../lib/report-form";
import { SETTINGS, UNDECIDED_SETTINGS } from "../../lib/settings";

/**
 * Phase 4 of the upgrade, Step A: the student's report form
 * (docs/report-form.md). Requirements FR-REP-01 to FR-REP-08.
 */
const page = readFileSync("app/student/screen.tsx", "utf8");
const formPart = page.slice(page.indexOf("{/* Submit */}"), page.indexOf("{/* History */}"));
const cards = readFileSync("components/UrgencyCards.tsx", "utf8");
const where = readFileSync("components/LocationChoice.tsx", "utf8");
const server = readFileSync("lib/server/reports.ts", "utf8");
const setup = readFileSync("scripts/appwrite-setup.mjs", "utf8");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const listIn = (name: string): string[] => JSON.parse(setup.match(new RegExp(`const ${name} = (\\[[^\\]]*\\]);`))![1]);

/** A form that can be sent: a fault in the whole room. */
const filled = (over: Partial<ReportFormValues> = {}): ReportFormValues => ({
  title: "The tap in the kitchen drips", category: "plumbing", urgency: "normal", location: "room", area: "", entryAllowed: false,
  description: "It has dripped since Monday evening.", photo: null, ...over,
});
const words = (key: string) => [en[key as MessageKey], lt[key as MessageKey]];

describe("the counts above the form", () => {
  it("FR-REP-01: the four groups add up to the total, and a report that waits for a technician counts as waiting", () => {
    expect(studentCounts({ open: 2, assigned: 1, inProgress: 3, resolved: 4, closed: 5 })).toEqual({ total: 15, waiting: 3, inProgress: 3, resolved: 4, closed: 5 });
    expect(studentCounts({ open: 0, assigned: 0, inProgress: 0, resolved: 0, closed: 0 })).toEqual({ total: 0, waiting: 0, inProgress: 0, resolved: 0, closed: 0 });
    for (const summary of [{ open: 1, assigned: 0, inProgress: 0, resolved: 0, closed: 0 }, { open: 7, assigned: 3, inProgress: 2, resolved: 9, closed: 40 }, { open: 0, assigned: 5, inProgress: 0, resolved: 1, closed: 0 }]) {
      const counts = studentCounts(summary);
      expect(counts.waiting + counts.inProgress + counts.resolved + counts.closed).toBe(counts.total);
    }
  });
  it("FR-REP-01: the page shows the five numbers as one small row, counted by the server", () => {
    expect(page).toContain("const counts = studentCounts(list.summary);");
    expect(page).toContain("([\"total\", \"waiting\", \"inProgress\", \"resolved\", \"closed\"] as const).map((key) => (");
    expect(page).toContain("<ul aria-label={t(\"report.count.label\")}");
    // The four big cards of before are gone.
    expect(page).not.toContain("StatGrid");
    for (const key of ["total", "waiting", "inProgress", "resolved", "closed"]) for (const word of words(`report.count.${key}`)) expect(word, key).toBeTruthy();
  });
});

describe("the category", () => {
  it("FR-REP-02: Cleaning and Pests are categories, in the settings file, in the rules and in the database script alike", () => {
    expect(SETTINGS.faultCategories).toEqual(["electrical", "plumbing", "hvac", "structural", "internet", "furniture", "cleaning", "pests", "other"]);
    expect(CATEGORY_VALUES).toBe(SETTINGS.faultCategories);
    expect(listIn("CATEGORIES")).toEqual([...SETTINGS.faultCategories]);
    for (const category of ["cleaning", "pests"]) expect(reportInputSchema.safeParse({ ...reportRequest(filled()), category }).success, category).toBe(true);
    expect(reportInputSchema.safeParse({ ...reportRequest(filled()), category: "garden" }).success).toBe(false);
  });
  it("FR-REP-02: every category has a word in both languages", () => {
    for (const category of CATEGORY_VALUES) for (const word of words(`category.${category}`)) expect(word, category).toBeTruthy();
    expect(words("category.cleaning")).toEqual(["Cleaning", "Valymas"]);
    expect(words("category.pests")).toEqual(["Pests", "Kenkėjai"]);
  });
  it("FR-REP-02: the form starts without a category, and a form without one is not sent", () => {
    expect(emptyReportForm().category).toBe("");
    expect(reportFormProblem(filled({ category: "" }), false)).toBe("report.error.category");
    expect(reportFormProblem(filled({ category: "garden" }), false)).toBe("report.error.category");
    expect(formPart).toContain("<Field label={t(\"report.field.category\")} required htmlFor=\"category\">");
    expect(formPart).toContain("<option value=\"\">{t(\"report.field.category.choose\")}</option>");
    expect(formPart).toContain("{CATEGORY_VALUES.map((value) => (");
  });
});

describe("where the fault is", () => {
  it("FR-REP-03: the three places are my bed area, the whole room and a shared area", () => {
    expect(LOCATION_VALUES).toEqual(["bed", "room", "shared"]);
    expect([...listIn("LOCATION_TYPES")].sort()).toEqual([...LOCATION_VALUES].sort());
    for (const location of LOCATION_VALUES) {
      expect(reportInputSchema.safeParse({ ...reportRequest(filled()), location, area: location === "shared" ? "kitchen" : null }).success, location).toBe(true);
      for (const word of words(`report.where.${location}`)) expect(word, location).toBeTruthy();
    }
    expect(reportInputSchema.safeParse({ ...reportRequest(filled()), location: "garden" }).success).toBe(false);
    expect(where).toContain("{LOCATION_VALUES.map((value) => {");
    expect(emptyReportForm().location).toBe("room");
  });
  it("FR-REP-03: \"my bed area\" needs a bed; without one the form says why and the server refuses", () => {
    expect(bedProblem("bed", null)).toBe(NO_BED);
    expect(bedProblem("bed", "")).toBe(NO_BED);
    expect(bedProblem("bed", "B")).toBeNull();
    expect(bedProblem("room", null)).toBeNull();
    expect(bedProblem("shared", null)).toBeNull();
    expect(reportFormProblem(filled({ location: "bed" }), false)).toBe("report.where.bed.none");
    expect(reportFormProblem(filled({ location: "bed" }), true)).toBeNull();
    // The choice cannot be made on the page, and the reason is beside it.
    expect(where).toContain("const off = value === \"bed\" && !bedLetter;");
    expect(where).toContain("disabled={off}");
    expect(where).toContain("{!bedLetter && <p id={`${name}-bed-note`}");
    const bedFor = between(server, "async function bedFor", "\n}\n");
    expect(bedFor).toContain("const problem = bedProblem(location, bedLetter);");
    expect(bedFor).toContain("if (problem) throw new HttpError(400, problem);");
  });
  it("FR-REP-03: a fault at the bed is a fault inside the room: the question about entering is asked and a visit code is needed", () => {
    expect(asksAboutEntry("bed")).toBe(true);
    expect(asksAboutEntry("room")).toBe(true);
    expect(asksAboutEntry("shared")).toBe(false);
    expect(isSharedArea({ locationType: "bed", area: null })).toBe(false);
    expect(reportFormProblem(filled({ location: "bed", entryAllowed: null }), true)).toBe("report.error.entry");
    expect(reportFormProblem(filled({ location: "shared", area: "kitchen", entryAllowed: null }), false)).toBeNull();
    expect(formPart).toContain("{asksAboutEntry(form.location) && <EntryChoice");
  });
  it("FR-REP-03: staff read the bed with the room, in both languages; a report about the whole room reads as before", () => {
    const atBed = { dormitory: "Dormitory A", roomNumber: "204", locationType: "bed", area: null, bedLetter: "B" };
    expect(bedOf(atBed)).toBe("B");
    expect(placeLabel(atBed)).toBe("Dormitory A, room 204, bed B");
    expect(placeShort(atBed)).toBe("Room 204, bed B");
    expect(placeLine(en, atBed)).toBe("Dormitory A · Room 204, bed B");
    expect(placeLine(lt, atBed)).toBe("Dormitory A · Kambarys 204, lova B");
    // A letter on a report that is not about a bed is not shown.
    const inRoom = { ...atBed, locationType: "room" };
    expect(bedOf(inRoom)).toBeNull();
    expect(placeLabel(inRoom)).toBe("Dormitory A, room 204");
    expect(placeShort(inRoom)).toBe("Room 204");
    expect(placeLine(en, inRoom)).toBe("Dormitory A · Room 204");
    expect(bedOf({ locationType: "bed", bedLetter: null })).toBeNull();
  });
});

describe("dormitory, room and bed come from the account", () => {
  it("FR-REP-08: the form sends no dormitory, room or bed, and the server's schema drops them if somebody adds them", () => {
    expect(Object.keys(reportRequest(filled({ location: "bed" }))).sort()).toEqual(["area", "category", "description", "entryAllowed", "location", "title", "urgency"]);
    const parsed = reportInputSchema.parse({ ...reportRequest(filled({ location: "bed" })), bedLetter: "Z", dormitory: "Dormitory B", roomNumber: "999", roomId: "x", studentId: "test-admin" });
    for (const key of ["bedLetter", "dormitory", "roomNumber", "roomId", "studentId"]) expect(key in parsed, key).toBe(false);
  });
  it("FR-REP-08: the bed letter is read from the caller's own stay and stored only for \"my bed area\"", () => {
    expect(storedBed("bed", "B")).toBe("B");
    expect(storedBed("bed", null)).toBeNull();
    expect(storedBed("room", "B")).toBeNull();
    expect(storedBed("shared", "B")).toBeNull();
    expect(storedLocation({ location: "bed", area: "kitchen" })).toEqual({ locationType: "bed", area: null });
    const bedFor = between(server, "async function bedFor", "\n}\n");
    expect(bedFor).toContain("if (location !== \"bed\") return null;");
    expect(bedFor).toContain("const bedLetter = await bedLetterOfResident(actor.id);");
    for (const use of ["export async function createReport", "export async function editReport"]) {
      const body = between(server, use, "\n}\n");
      expect(body, use).toContain("const bedLetter = await bedFor(actor, parsed.data.location);");
      expect(body, use).toContain("...contentOf(parsed.data, bedLetter),");
    }
    const bedOfResident = between(readFileSync("lib/server/accommodation.ts", "utf8"), "export async function bedLetterOfResident", "\n}\n");
    expect(bedOfResident).toContain("residenceOf(await liveAllocations(\"residentId\", residentId), today())");
    expect(bedOfResident).toContain("return bed && bed.active && bed.roomId === residence.roomId ? bed.letter : null;");
  });
  it("FR-REP-08: a report about a room or a shared area is written exactly as before this phase, without the new column", () => {
    const content = between(server, "function contentOf", "\n}\n");
    expect(content).toContain("const letter = storedBed(location, bedLetter);");
    expect(content).toContain("...(letter ? { bedLetter: letter } : {})");
    // An edit that moves a report away from the bed removes the letter, and only then touches the column.
    expect(between(server, "export async function editReport", "\n}\n")).toContain("...(report.bedLetter && parsed.data.location !== \"bed\" ? { bedLetter: null } : {}),");
  });
  it("FR-REP-08: the page shows the place from the account and has no field for it", () => {
    expect(page).toContain("fetchProfile().then((profile) => active && setBedLetter(profile.home?.bedLetter ?? null))");
    expect(page).toContain("t(\"report.place.bed\", { dormitory: userProfile.dormitory, room, letter: bedLetter })");
    expect(formPart).not.toMatch(/id="(dormitory|room|bed)"/);
    for (const key of ["report.place", "report.place.bed", "report.noRoom", "report.form.intro"]) for (const word of words(key)) expect(word, key).toBeTruthy();
  });
});

describe("how urgent it is", () => {
  it("FR-REP-04: three cards, the calmest first, and none is chosen for the student", () => {
    expect(URGENCY_ORDER).toEqual(["normal", "urgent", "emergency"]);
    expect([...URGENCY_ORDER].sort()).toEqual([...CLASSIFICATION_VALUES].sort());
    expect(emptyReportForm().urgency).toBe("");
    expect(reportFormProblem(filled({ urgency: "" }), false)).toBe("report.error.urgency");
    expect(cards).toContain("{URGENCY_ORDER.map((urgency) => {");
    expect(formPart).toContain("<UrgencyCards name=\"urgency\" value={form.urgency}");
    expect(words("report.field.urgency")).toEqual(["How urgent is it?", "Kaip skubu?"]);
    // The older wording is gone from the page.
    expect(page).not.toMatch(/Maintenance classification|Calculated priority|How priority works/);
  });
  it("FR-REP-04: each card has a name, everyday examples and the time of the first reaction from the settings file", () => {
    for (const urgency of URGENCY_ORDER) {
      for (const key of [`report.urgency.${urgency}`, `report.urgency.${urgency}.examples`]) for (const word of words(key)) expect(word, key).toBeTruthy();
      expect(responseHours(urgency)).toBe(SETTINGS.responseHours[urgency]);
    }
    expect(cards).toContain("t(\"report.urgency.response\", { hours: String(responseHours(urgency)) })");
    for (const word of words("report.urgency.response")) expect(placeholdersOf(word)).toEqual(["hours"]);
  });
  it("FR-REP-04: the times of the first reaction are still undecided values of the settings file; the form shows the time without the word SAMPLE", () => {
    expect(UNDECIDED_SETTINGS.map((s) => s.name)).toContain("responseHours");
    for (const word of words("report.urgency.response")) expect(word).not.toMatch(/SAMPLE/); // changed on purpose on 2026-12-06 (D90): until then each card said "(SAMPLE value)"
  });
  it("FR-REP-04: the form says that staff may change the urgency", () => {
    expect(en["report.urgency.note"]).toBe("Staff may change the urgency after checking your report.");
    expect(lt["report.urgency.note"]).toBeTruthy();
    expect(cards).toContain("{t(\"report.urgency.note\")}");
  });
  it("FR-REP-04: the chosen card is marked by a thick border, bold text and a tick, not by colour", () => {
    expect(cards).toContain("on ? \"border-2 border-ink bg-surface-2\" : \"border-line hover:border-line-strong\"");
    expect(cards).toContain("{on && <Icon.Check");
    expect(cards).not.toMatch(/(red|orange|amber|yellow|green|blue)-\d/);
  });
});

describe("an emergency", () => {
  it("FR-REP-05: choosing \"Emergency\" shows a warning, and nothing else does", () => {
    expect(showsEmergencyWarning("emergency")).toBe(true);
    for (const other of ["normal", "urgent", "", "EMERGENCY"]) expect(showsEmergencyWarning(other), other).toBe(false);
    expect(cards).toContain("{showsEmergencyWarning(value) && (");
    expect(cards).toContain("<div role=\"alert\"");
  });
  it("FR-REP-05: the \"Call\" button calls the number of the settings file, and only digits reach the link", () => {
    expect(EMERGENCY_NUMBER).toBe(SETTINGS.emergencyNumber);
    expect(EMERGENCY_NUMBER).toBe("112");
    expect(callLink()).toBe("tel:112");
    expect(callLink("+370 (5) 123 45")).toBe("tel:+370512345");
    expect(callLink("112\"><script>alert(1)</script>")).toBe("tel:1121");
    expect(cards).toContain("<a href={callLink()} className={cx(btn.primary, \"mt-3\")}>{t(\"report.emergency.call\", { number: EMERGENCY_NUMBER })}</a>");
    // No number is written into the texts or the page: it comes from one place.
    for (const key of ["report.emergency.title", "report.emergency.call"]) for (const word of words(key)) {
      expect(placeholdersOf(word), key).toEqual(["number"]);
      expect(word, key).not.toContain("112");
    }
    expect(cards).not.toContain("112");
  });
});

describe("what the form checks before sending", () => {
  it("FR-REP-07: a complete form can be sent, and each thing that is missing is named, in the order of the form", () => {
    expect(reportFormProblem(filled(), false)).toBeNull();
    expect(reportFormProblem(emptyReportForm(), false)).toBe("report.error.title");
    const cases: [Partial<ReportFormValues>, MessageKey][] = [
      [{ title: "abc" }, "report.error.title"], [{ title: "x".repeat(121) }, "report.error.title"], [{ title: "     " }, "report.error.title"],
      [{ category: "" }, "report.error.category"], [{ urgency: "" }, "report.error.urgency"],
      [{ location: "garden" as never }, "report.error.where"],
      [{ location: "shared", area: "" }, "report.error.area"], [{ location: "shared", area: "garden" }, "report.error.area"],
      [{ entryAllowed: null }, "report.error.entry"],
      [{ description: "too short" }, "report.error.description"], [{ description: "x".repeat(2001) }, "report.error.description"],
      [{ photo: { type: "application/pdf", size: 10 } }, "report.error.photo.type"], [{ photo: { type: "image/png", size: MAX_PHOTO_BYTES + 1 } }, "report.error.photo.size"],
    ];
    for (const [over, key] of cases) expect(reportFormProblem(filled(over), false), JSON.stringify(over).slice(0, 40)).toBe(key);
    expect(reportFormProblem(filled({ photo: { type: "image/jpeg", size: MAX_PHOTO_BYTES } }), false)).toBeNull();
    // Two things missing: the one that comes first on the form is named.
    expect(reportFormProblem(filled({ category: "", description: "" }), false)).toBe("report.error.category");
  });
  it("FR-REP-07: every message the form can show exists in both languages", () => {
    const keys = [
      "report.error.title", "report.error.category", "report.error.urgency", "report.error.where", "report.where.bed.none", "report.error.area", "report.error.entry",
      "report.error.description", "report.error.photo.type", "report.error.photo.size", "report.sent", "report.failed", "report.submit", "report.submitting",
    ];
    for (const key of keys) for (const word of words(key)) expect(word, key).toBeTruthy();
    expect(page).toContain("if (problem) { setNotice({ tone: \"error\", text: t(problem) }); return; }");
  });
  it("FR-REP-07: what is sent passes the server's own check, with the area only for a shared area and no entry permission for one", () => {
    expect(reportRequest(filled({ title: "  The tap in the kitchen drips  ", area: "kitchen", entryAllowed: true }))).toEqual({
      title: "The tap in the kitchen drips", category: "plumbing", urgency: "normal", description: "It has dripped since Monday evening.", location: "room", area: null, entryAllowed: true,
    });
    expect(reportRequest(filled({ location: "shared", area: "kitchen", entryAllowed: true }))).toMatchObject({ location: "shared", area: "kitchen", entryAllowed: false });
    for (const form of [filled(), filled({ location: "bed", entryAllowed: true }), filled({ location: "shared", area: "laundry", entryAllowed: null }), filled({ urgency: "emergency", category: "pests" })]) {
      expect(reportFormProblem(form, true)).toBeNull();
      expect(reportInputSchema.safeParse(reportRequest(form)).success).toBe(true);
    }
  });
  it("FR-REP-07: the form takes every word from the language files, and every field has a name", () => {
    // No English text is written into the form itself.
    expect(formPart).not.toMatch(/(label|placeholder|title)="[A-Za-z]/);
    expect(formPart).not.toMatch(/>\s*[A-Z][a-z]+ [a-z]+[^<{]*</);
    for (const id of ["title", "category", "description"]) expect(formPart, id).toContain(`htmlFor="${id}"`);
    for (const component of [cards, where]) {
      expect(component).toContain("const { t } = useWords();");
      expect(component).toContain("<legend");
    }
    const entry = between(readFileSync("components/VisitCode.tsx", "utf8"), "export function EntryChoice", "\n}\n");
    expect(entry).toContain("<legend className=\"text-sm font-medium text-ink\">{t(\"report.entry.question\")}");
    for (const key of ["report.entry.question", "report.entry.note", "report.entry.yes", "report.entry.no"]) for (const word of words(key)) expect(word, key).toBeTruthy();
  });
  it("FR-REP-07: every choice on the form is at least 44 px tall", () => {
    expect(where).toContain("flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink");
    expect(cards).toContain("relative flex min-h-11 cursor-pointer flex-col");
    expect(readFileSync("components/VisitCode.tsx", "utf8")).toContain("<label key={String(o.value)} className=\"flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink\">");
  });
});

describe("the side panel", () => {
  it("FR-REP-06: \"What happens next\" has four steps in both languages", () => {
    expect(formPart).toContain("{t(\"report.next.title\")}");
    expect(formPart).toContain("{[1, 2, 3, 4].map((step) => (");
    for (const step of [1, 2, 3, 4]) for (const word of words(`report.next.${step}`)) expect(word, String(step)).toBeTruthy();
  });
  it("FR-REP-06: \"Your latest report\" shows the newest report with its status and what happens next, in the reader's language", () => {
    expect(page).toContain("const latest = filterStatus === \"all\" && !list.refreshing ? reports[0] ?? null : null;");
    expect(formPart).toContain("{statusWord(latest.status, \"student\", messages)}");
    expect(formPart).toContain("{whatHappensNext(latest, new Date(), messages, dates)}");
    expect(formPart).toContain("{t(\"report.latest.none\")}");
    // Going back to the form clears the status filter of "My reports", so the newest report is the first of the list.
    expect(between(page, "const showTab", "};")).toContain("if (tab === \"submit\") setFilterStatus(\"all\");");
    for (const key of ["report.latest.title", "report.latest.none", "report.latest.sent", "report.latest.open"]) for (const word of words(key)) expect(word, key).toBeTruthy();
  });
});

describe("the database", () => {
  it("FR-REP-03: the script adds one column to a report and values to two lists, and removes nothing", () => {
    expect(setup).toContain("text(\"bedLetter\", 4),");
    expect(listIn("LOCATION_TYPES")).toEqual(["room", "shared", "bed"]);
    // The values that were there before are all still listed.
    for (const old of ["electrical", "plumbing", "hvac", "structural", "internet", "furniture", "other"]) expect(listIn("CATEGORIES")).toContain(old);
    expect(between(setup, "async function addMissingListValues", "\n}\n")).toContain("elements: [...have, ...missing]");
  });
});
