import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { CATEGORY_VALUES } from "../../lib/maintenance";
import { valueWord } from "../../lib/queue-words";
import { SETTINGS } from "../../lib/settings";

/**
 * Fast mode, section 3: the Rooms page checked against the owner's
 * prototype (docs/rooms-and-beds.md, section 11). What was missing was not
 * a part of the picture but the second language on the three older parts of
 * the page, a question asked on the page, and a warning. Requirements
 * FR-BED-12 to FR-BED-14. Decision D79.
 */
/** A file of the project as text, with the line endings of every computer read as one. */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const page = read("app/admin/accommodation/screen.tsx");
const board = read("components/RoomsBoard.tsx");
const keysIn = (text: string): string[] => [...text.matchAll(/\bt\("([a-zA-Z0-9.-]+)"/g)].map((m) => m[1]);
const own = (Object.keys(en) as MessageKey[]).filter((key) => /^(alloc|dorm|roomtype)\./.test(key) || key.startsWith("rooms.review.") || key.startsWith("rooms.close.warning."));

describe("the Rooms page in both languages", () => {
  it("FR-BED-12: every word of the page comes from the language files; no sentence is written in the page itself", () => {
    expect(page).toContain("const { t } = useWords();");
    // The page no longer reads the English file directly, and has no English text between its tags or in a label, a hint or a message.
    expect(page).not.toContain("@/lib/messages/en");
    expect(page).not.toMatch(/>\s*[A-Z][a-z]+ [a-z]+[^<{]*</);
    expect(page).not.toMatch(/(label|hint|placeholder|title|aria-label)="[A-Z]/);
    expect(page).not.toMatch(/"[A-Z][a-z]+ [a-z ]+[a-z]\.?"/);
    const keys = keysIn(page);
    expect(keys.length).toBeGreaterThan(60);
    for (const key of keys) {
      expect(en[key as MessageKey], key).toBeTruthy();
      expect(lt[key as MessageKey], `${key} (lt)`).toBeTruthy();
    }
  });
  it("FR-BED-12: the words made for the three older parts are in English and in the Lithuanian draft, and each one is used", () => {
    expect(own.length).toBe(70);
    const all = `${page}\n${board}`;
    // The states of a stay are put together from the state ("alloc.state." + "current").
    const viaState = (key: string) => key.startsWith("alloc.state.");
    for (const key of own) {
      expect(lt[key], key).toBeTruthy();
      expect(lt[key], key).not.toBe(en[key]);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
      expect(all.includes(`"${key}"`) || viaState(key), key).toBe(true);
    }
    expect(page).toContain("<Tag>{t(`alloc.state.${a.state}`)}</Tag>");
    for (const state of ["current", "upcoming", "past", "cancelled"]) expect(en[`alloc.state.${state}` as MessageKey], state).toBeTruthy();
    // The words that were on the page before are kept as they were.
    expect(en["alloc.state.current"]).toBe("Living there now");
    expect(en["alloc.rule"]).toBe("Allocations are never deleted: an ended or cancelled allocation stays as the record of who lived where.");
    expect(en["dorm.rule"]).toBe("A dormitory is never deleted. One that is no longer used is marked as not in use.");
  });
  it("FR-BED-12: a kind of fault and a shared area are said in the reader's language on the Rooms page", () => {
    expect(board).toContain("room.repeatFaults.map((kind) => valueWord(messages, \"category\", kind))");
    expect(board).toContain("row.repeat.map((kind) => valueWord(messages, \"category\", kind))");
    expect(board).toContain("{valueWord(messages, \"area\", row.area)}");
    expect(board).not.toMatch(/categoryLabel|areaLabel/);
    // Every kind of fault and every shared area has a word in both languages.
    for (const kind of CATEGORY_VALUES) {
      expect(valueWord(en, "category", kind), kind).not.toBe(kind);
      expect(valueWord(lt, "category", kind), kind).not.toBe(kind);
    }
    for (const area of SETTINGS.sharedAreas) {
      expect(valueWord(en, "area", area), area).not.toBe(area);
      expect(valueWord(lt, "area", area), area).not.toBe(area);
    }
  });
});

describe("cancelling a coming stay, and closing a room", () => {
  it("FR-BED-13: cancelling a coming stay asks its question on the page, and nothing is sent before \"yes\"", () => {
    expect(page).not.toContain("window.confirm");
    // The button only opens the question.
    expect(page).toContain("onClick={() => { setCancellingId(a.id); setMessage(null); }}>{t(\"alloc.cancel\")}</button>");
    const question = between(page, "<div role=\"alertdialog\" aria-labelledby={`cancel-${a.id}`}", "</div>\n                            </div>");
    expect(question).toContain("t(\"alloc.cancel.confirm\", { name: a.residentName, date: a.startDate })");
    expect(question).toContain("{t(\"alloc.cancel.note\")}");
    expect(question).toContain("onClick={() => run(() => cancelAllocation(a.id), t(\"alloc.cancel.done\"), () => setCancellingId(null))}>{t(\"alloc.cancel.yes\")}</button>");
    expect(question).toContain("onClick={() => setCancellingId(null)}>{t(\"alloc.cancel.no\")}</button>");
    // The one place that calls the server is the "yes" of the question.
    expect(page.match(/cancelAllocation\(/g)).toHaveLength(1);
    expect(en["alloc.cancel.confirm"]).toBe("Cancel the stay of {name} that starts on {date}?");
    expect(en["alloc.cancel.note"]).toContain("stays in the list as cancelled");
  });
  it("FR-BED-14: before a room with residents is closed, the form says that closing does not move them", () => {
    const form = between(board, "<Field label={t(\"rooms.field.status\")} required htmlFor=\"room-status\">", "</Field>");
    // Only when the status is being changed to closed, and somebody lives there today.
    expect(form).toContain("{status === \"closed\" && room.status !== \"closed\" && room.occupiedToday > 0 && (");
    expect(form).toContain("<p role=\"alert\"");
    expect(form).toContain("t(room.occupiedToday === 1 ? \"rooms.close.warning.one\" : \"rooms.close.warning.many\", { count: room.occupiedToday })");
    expect(en["rooms.close.warning.many"]).toBe("{count} residents live in this room today. Closing the room does not move them; it only stops new residents from being placed here.");
    expect(en["rooms.close.warning.one"]).toContain("1 resident lives in this room today.");
  });
});
