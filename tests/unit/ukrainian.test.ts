/**
 * The Ukrainian draft (Group G of the order of 2026-12-07, item 36; the
 * owner's choice of 10 December 2026). Written by AI tools, not checked by a
 * native speaker, as the Lithuanian one (D44).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DRAFT_LOCALES, LOCALES, dateLocaleOf, localeFrom, messagesFor } from "../../lib/locale";
import { en, message, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { uk } from "../../lib/messages/uk";

describe("the Ukrainian draft", () => {
  it("NFR-09: Ukrainian is a third language of the switch, with every text of the English file and the same placeholders", () => {
    expect(LOCALES).toContain("uk");
    expect(localeFrom("uk")).toBe("uk");
    expect(messagesFor("uk")).toBe(uk);
    expect(Object.keys(uk).sort()).toEqual(Object.keys(en).sort());
    for (const key of Object.keys(en) as MessageKey[]) {
      expect(typeof uk[key], key).toBe("string");
      expect(uk[key].trim().length, key).toBeGreaterThan(0);
      expect(placeholdersOf(uk[key]), key).toEqual(placeholdersOf(en[key]));
    }
    expect(dateLocaleOf("uk")).toBe("uk-UA");
  });
  it("NFR-09: the Ukrainian text is marked as an unchecked draft, in the file and on the page", () => {
    expect(DRAFT_LOCALES).toContain("uk");
    expect(readFileSync("lib/messages/uk.ts", "utf8")).toContain("UNCHECKED DRAFT");
    expect(uk["lang.draft"]).toMatch(/чернетк/i);
    for (const messages of [en, uk]) expect(messages["lang.uk"]).toBe("Українська");
  });
  it("NFR-09: almost every text is written in Ukrainian letters; the few that are not are names that stay the same", () => {
    const latin = (Object.keys(en) as MessageKey[]).filter((key) => !/[А-Яа-яІіЇїЄєҐґ]/.test(uk[key]));
    // Two texts are only placeholders and signs, the same in every language.
    expect(latin.sort()).toEqual(["lang.en", "lang.lt", "moveout.admin.decidedBy", "notices.when.range"]);
    expect(message("signin.button", {}, uk)).not.toBe(message("signin.button", {}, en));
  });
});
