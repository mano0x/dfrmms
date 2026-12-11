/**
 * The Russian draft (Group G of the order of 2026-12-07, item 36). The owner
 * first chose Ukrainian (10 December 2026) and on 11 December 2026 asked for
 * Russian in its place. Written by AI tools, not checked by a native speaker,
 * as the Lithuanian one (D44).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DRAFT_LOCALES, LOCALES, dateLocaleOf, localeFrom, messagesFor } from "../../lib/locale";
import { en, message, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { ru } from "../../lib/messages/ru";

describe("the Russian draft", () => {
  it("NFR-09: Russian is the third language of the switch, with every text of the English file and the same placeholders; Ukrainian is gone", () => {
    expect([...LOCALES]).toEqual(["en", "lt", "ru"]);
    expect(localeFrom("ru")).toBe("ru");
    expect(localeFrom("uk")).toBe("en");
    expect(messagesFor("ru")).toBe(ru);
    expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort());
    for (const key of Object.keys(en) as MessageKey[]) {
      expect(typeof ru[key], key).toBe("string");
      expect(ru[key].trim().length, key).toBeGreaterThan(0);
      expect(placeholdersOf(ru[key]), key).toEqual(placeholdersOf(en[key]));
    }
    expect(dateLocaleOf("ru")).toBe("ru-RU");
  });
  it("NFR-09: the Russian text is marked as an unchecked draft, in the file and on the page", () => {
    expect(DRAFT_LOCALES).toContain("ru");
    expect(readFileSync("lib/messages/ru.ts", "utf8")).toContain("UNCHECKED DRAFT");
    expect(ru["lang.draft"]).toMatch(/черновик/i);
    for (const messages of [en, ru]) expect(messages["lang.ru"]).toBe("Русский");
  });
  it("NFR-09: almost every text is written in Russian letters; the few that are not are names, or only placeholders and signs", () => {
    const latin = (Object.keys(en) as MessageKey[]).filter((key) => !/[А-Яа-яЁё]/.test(ru[key]));
    expect(latin.sort()).toEqual(["lang.en", "lang.lt", "moveout.admin.decidedBy"]);
    expect(message("signin.button", {}, ru)).not.toBe(message("signin.button", {}, en));
  });
});
