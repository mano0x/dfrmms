import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en, placeholdersOf, type MessageKey } from "../../lib/messages/en";
import { lt } from "../../lib/messages/lt";
import { MANUAL, MANUAL_ROLES, manualIn, stepText } from "../../lib/manual";
import { PRIVACY_SECTIONS, PRIVACY_TO_FILL_IN } from "../../lib/privacy";
import { ru } from "../../lib/messages/ru";
import { PUBLIC_PAGES, ROLES, mayOpen, moreFor, ownerOf, tabsFor } from "../../lib/roles";
import { SETTINGS } from "../../lib/settings";

/**
 * The pages anybody can read without signing in (2026-12-05,
 * docs/public-pages.md): the landing part of the first screen (FR-UX-36),
 * the user manual (FR-UX-37) and the draft of the privacy notice (SEC-17).
 */
/** A file of the project as text, with the line endings of every computer read as one. */
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const firstScreen = read("app/page.tsx");
const landing = read("components/Landing.tsx");
const frame = read("components/PublicPage.tsx");
const manualPage = read("app/manual/screen.tsx");
const privacyPage = read("app/privacy/screen.tsx");
const helpPage = read("app/help/screen.tsx");
const PUBLIC_FILES = { landing, frame, manualPage, privacyPage, manualGuard: read("app/manual/page.tsx"), privacyGuard: read("app/privacy/page.tsx") };

const has = (key: string) => key in en && key in lt;
const both = [en, lt] as const;
const keysWith = (prefix: string) => (Object.keys(en) as MessageKey[]).filter((key) => key.startsWith(prefix));
/** Every text of the manual: titles, introductions and steps. */
const manualKeys = (): MessageKey[] => MANUAL.flatMap((part) => [part.title, part.intro, ...part.tasks.flatMap((task) => [task.title, ...task.steps.map((step) => step.text)])]);

describe("the pages for everybody", () => {
  it("FR-UX-37: the user manual and the privacy notice open without signing in, and for every role", () => {
    for (const page of ["/manual", "/privacy"]) {
      expect(PUBLIC_PAGES).toContain(page);
      expect(ownerOf(page)).toBe("public");
      expect(mayOpen(null, page)).toBe(true);
      for (const role of ROLES) expect(mayOpen(role, page), role).toBe(true);
      expect(existsSync(`app${page}/page.tsx`), page).toBe(true);
    }
    // A look-alike address belongs to nobody.
    for (const path of ["/manuals", "/manual/admin", "/privacy-policy"]) expect(ownerOf(path), path).toBeNull();
  });
  it("SEC-17: a public page shows text only: it reads no account and asks the server for nothing", () => {
    for (const [name, text] of Object.entries(PUBLIC_FILES)) {
      expect(text, name).not.toMatch(/useAuth|requireCaller|getCaller|\bapi\(|\bapi<|fetch\(|localStorage|document\.cookie/);
      // Nothing is loaded from another website (SEC-09).
      expect(text, name).not.toMatch(/https?:\/\//);
    }
  });
  it("NFR-03: the public pages stay black, white and grey", () => {
    for (const [name, text] of Object.entries(PUBLIC_FILES)) {
      expect(text, name).not.toMatch(/(text|bg|border|ring|from|to)-(red|blue|green|yellow|amber|indigo|sky|emerald|rose|orange|purple|pink|teal|cyan|lime|violet|fuchsia)-/);
      expect(text, name).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|dark:/);
    }
  });
  it("NFR-04: every link and button of the public pages is at least 44 px tall", () => {
    for (const [name, text] of Object.entries({ landing, frame, manualPage })) {
      // The whole opening tag; the ">" of an arrow function inside it is not its end.
      const controls = [...text.matchAll(/<(Link|a|button)\b(?:=>|[^>])*>/g)].map((m) => m[0]);
      expect(controls.length, name).toBeGreaterThan(0);
      for (const control of controls) expect(control, `${name}: ${control.slice(0, 60)}`).toMatch(/min-h-11|btn\.(primary|secondary)|className=\{linkCls\}/);
    }
    expect(frame).toMatch(/const linkCls = "inline-flex min-h-11 /);
  });
  it("FR-UX-04: every text of the public pages exists in both languages, with the same placeholders, and the Lithuanian draft has words of its own", () => {
    const keys = [...keysWith("landing."), ...keysWith("manual."), ...keysWith("privacy."), ...keysWith("public.")];
    expect(keys.length).toBeGreaterThan(150);
    for (const key of keys) {
      expect(key in lt, key).toBe(true);
      expect(placeholdersOf(lt[key]), key).toEqual(placeholdersOf(en[key]));
      expect(lt[key], key).not.toBe(en[key]);
    }
    // The pages take every sentence from the texts file.
    for (const [name, text] of Object.entries({ landing, frame, manualPage, privacyPage })) {
      for (const key of [...text.matchAll(/\bt\("([a-zA-Z0-9.-]+)"/g)].map((m) => m[1])) expect(has(key), `${name}: ${key}`).toBe(true);
    }
  });
});

describe("the landing part of the first screen", () => {
  it("FR-UX-36: the sign-in box stays first; the landing part comes below it and is reached with one link", () => {
    // FR-UX-01 holds: one box, on the first screen, before anything else.
    expect(firstScreen).toContain("body: { email, password }");
    expect(firstScreen.indexOf("<Landing />")).toBeGreaterThan(firstScreen.indexOf("</main>"));
    expect(firstScreen.match(/<Landing \/>/g)).toHaveLength(1);
    expect(firstScreen).toContain("<div id=\"top\"");
    expect(firstScreen).toMatch(/<a href="#how"[^>]*>\s*\{t\("landing\.more"\)\}/);
    expect(landing).toContain("<div id=\"how\"");
    expect(landing).toContain("<a href=\"#top\"");
  });
  it("FR-UX-36: it says how a report goes in three steps, and what each of the five roles gets", () => {
    for (const messages of both) {
      for (const n of [1, 2, 3]) {
        expect(messages[`landing.how.s${n}.title` as MessageKey].length).toBeGreaterThan(3);
        expect(messages[`landing.how.s${n}.body` as MessageKey].length).toBeGreaterThan(30);
      }
      // No role is forgotten: the list is read from the rules.
      for (const role of ROLES) {
        expect(messages[`landing.who.${role}.title` as MessageKey], role).toBeTruthy();
        expect(messages[`landing.who.${role}.body` as MessageKey].length, role).toBeGreaterThan(30);
      }
    }
    expect(landing).toContain("MANUAL_ROLES.map((role) =>");
    expect([...MANUAL_ROLES].sort()).toEqual([...ROLES].sort());
    expect(MANUAL_ROLES[MANUAL_ROLES.length - 1]).toBe("admin");
  });
  it("FR-UX-36: it leads to the user manual and to the privacy notice, on the first screen and at the foot of every public page", () => {
    expect(landing).toMatch(/\["\/manual", "public\.manual", "landing\.links\.manual\.body"\], \["\/privacy", "public\.privacy", "landing\.links\.privacy\.body"\]/);
    expect(landing).toContain("<PublicFooter />");
    for (const href of ["/", "/manual", "/privacy"]) expect(frame).toContain(`<Link href="${href}" className={linkCls}>`);
    // The emergency line is on every public page, with the number from the settings.
    expect(frame).toContain("t(\"signin.emergency\", { number: SETTINGS.emergencyNumber })");
  });
  it("FR-UX-36: it promises nothing that is not decided: no SAMPLE value, no number, no price, no address", () => {
    for (const key of keysWith("landing.")) {
      for (const messages of both) {
        expect(messages[key], key).not.toMatch(/SAMPLE|\d|€|@|www\./);
      }
    }
    // What it says about personal data is what the system does (docs/data-inventory.md).
    expect(en["landing.data.p1"]).toContain("Frankfurt");
    expect(en["landing.data.p3"]).toMatch(/nothing from other websites/);
    expect(en["landing.data.p4"]).toMatch(/recorded/);
  });
});

describe("the user manual", () => {
  it("FR-UX-37: it has a part for everybody and a part for every role that exists, the administrator last", () => {
    expect(MANUAL.map((part) => part.id)).toEqual(["start", ...MANUAL_ROLES]);
    for (const role of ROLES) expect(MANUAL.some((part) => part.id === role), role).toBe(true);
    for (const part of MANUAL) {
      expect(part.tasks.length, part.id).toBeGreaterThanOrEqual(2);
      for (const task of part.tasks) expect(task.steps.length, task.id).toBeGreaterThanOrEqual(1);
    }
    // Task ids are the anchors of the page: each is used once.
    const ids = MANUAL.flatMap((part) => part.tasks.map((task) => task.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("FR-UX-37: every title, introduction and step is a text of its own in both languages", () => {
    // Found twice before: a missing text is shown as its internal name, and nothing fails. So each key is looked up here.
    const keys = manualKeys();
    expect(keys.length).toBeGreaterThan(80);
    for (const key of keys) expect(has(key), key).toBe(true);
    // And no text of the manual is left unused.
    const used = new Set<string>([...keys, "manual.title", "manual.lead", "manual.help"]);
    for (const key of keysWith("manual.")) expect(used.has(key), key).toBe(true);
  });
  it("FR-UX-37: a step names a button or a tab by the text the page itself shows, never by a word typed into the manual", () => {
    for (const part of MANUAL) {
      for (const task of part.tasks) {
        for (const step of task.steps) {
          const words = step.words ?? {};
          // Every gap of the sentence gets a word, and every word is used.
          expect(placeholdersOf(en[step.text]), step.text).toEqual(Object.keys(words).sort());
          for (const key of Object.values(words)) {
            expect(has(key), `${step.text}: ${key}`).toBe(true);
            // A word comes from the interface, not from the manual or the landing part.
            expect(key, step.text).not.toMatch(/^(manual|landing|privacy|public)\./);
          }
          for (const messages of both) {
            const sentence = stepText(step, messages);
            expect(sentence, step.text).not.toMatch(/[{}]/);
            for (const key of Object.values(words)) expect(sentence, `${step.text}: ${key}`).toContain(messages[key]);
          }
        }
      }
    }
    // Two examples, as a reader sees them.
    const student = manualIn(en).find((part) => part.id === "student")!;
    expect(student.tasks[0].steps[5]).toBe("Press \"Send report\".");
    expect(manualIn(lt).find((part) => part.id === "cleaner")!.tasks[0].steps[1]).toContain(lt["cleaning.my.done"]);
  });
  it("FR-UX-37: every tab a role sees is named in that role's part, or in the part for everybody", () => {
    const start = MANUAL[0];
    const wordsOf = (id: string) => new Set(MANUAL.filter((part) => part.id === id || part === start).flatMap((part) => part.tasks.flatMap((task) => task.steps.flatMap((step) => Object.values(step.words ?? {})))));
    for (const role of ROLES) {
      const named = wordsOf(role);
      const tabs = [...tabsFor(role).flatMap((group) => group.tabs), ...moreFor(role)];
      expect(tabs.length, role).toBeGreaterThan(0);
      for (const tab of tabs) expect(named.has(tab.label), `${role}: ${tab.label}`).toBe(true);
    }
  });
  it("FR-UX-37: the manual shows no internal name, no SAMPLE text, no price, no address and no telephone number", () => {
    for (const messages of both) {
      const text = JSON.stringify(manualIn(messages));
      expect(text).not.toMatch(/manual\.|nav\.|\bSAMPLE\b|€|@|www\.|\+370|\d{3,}/);
    }
    // The only digit the English manual needs is the length of a visit code.
    expect(manualKeys().filter((key) => /\d/.test(en[key]))).toEqual(["manual.technician.start.s1"]);
  });
  it("FR-UX-37: the page shows every part with its steps, a list of contents and a print button; the Help page leads to it", () => {
    expect(manualPage).toContain("const parts = manualIn(messages);");
    expect(manualPage).toContain("<section key={part.id} id={part.id}");
    expect(manualPage).toContain("<a href={`#${part.id}`}");
    expect(manualPage).toMatch(/<ol className="[^"]*list-decimal/);
    expect(manualPage).toContain("onClick={() => window.print()}");
    // On paper the header, the contents list and the foot are left out.
    expect(manualPage).toMatch(/<nav aria-labelledby="manual-contents" className="[^"]*print:hidden/);
    expect(frame.match(/print:hidden/g)!.length).toBeGreaterThanOrEqual(2);
    expect(manualPage).toContain("t(\"signin.emergency\", { number: SETTINGS.emergencyNumber })");
    expect(helpPage).toContain("<Link href=\"/manual\" className={btn.secondary}>{t(\"public.manual\")}</Link>");
  });
});

describe("the privacy notice", () => {
  it("SEC-17: the notice says at the top that it is a draft that no lawyer has checked", () => {
    expect(en["privacy.draft"]).toMatch(/^DRAFT\. /);
    expect(en["privacy.draft"]).toMatch(/not been checked by a lawyer/);
    expect(lt["privacy.draft"]).toMatch(/^JUODRAŠTIS\. /);
    expect(privacyPage.indexOf("t(\"privacy.draft\")")).toBeLessThan(privacyPage.indexOf("PRIVACY_SECTIONS.map("));
    expect(read("app/privacy/page.tsx")).toContain("Privacy notice (draft)");
  });
  it("SEC-17: who is responsible, how long data is kept and how to make a request say that they are not entered or not decided yet, and nothing else does; the word SAMPLE is not shown", () => {
    // These three cannot be written by the system. Nothing here invents an organisation, a period or a legal sentence.
    expect([...PRIVACY_TO_FILL_IN]).toEqual(["who", "long", "rights"]);
    for (const section of PRIVACY_SECTIONS) {
      for (const point of section.points) {
        for (const messages of both) {
          if (PRIVACY_TO_FILL_IN.includes(section.id)) expect(messages[point], point).toMatch(/^(Not entered yet|Not decided yet|Dar neįrašyta|Dar nenuspręsta): (?!.*SAMPLE)/); // changed on purpose on 2026-12-06 (D90): until then "SAMPLE: "
          else expect(messages[point], point).not.toMatch(/SAMPLE|^(Not entered yet|Not decided yet|Dar neįrašyta|Dar nenuspręsta): /);
        }
      }
    }
    const whole = PRIVACY_SECTIONS.flatMap((section) => section.points.map((point) => en[point])).join(" ");
    // Changed on purpose on 2026-12-11 (docs/partly-plan.md, item 1; FR-32): until then no number of months was allowed anywhere.
    // The section "how long" now names the proposed periods of the retention rules. Everywhere else the old rule holds, and in
    // that section a number of months must be a period of the settings file, so nothing is invented.
    expect(whole).not.toMatch(/GDPR|Article \d|legitimate interest|consent|\d+ (days|years)/i);
    const outsideLong = PRIVACY_SECTIONS.filter((section) => section.id !== "long").flatMap((section) => section.points.map((point) => en[point])).join(" ");
    expect(outsideLong).not.toMatch(/\d+ (days|months|years)/i);
    const allowed = new Set<number>(Object.values(SETTINGS.retentionMonths));
    for (const match of en["privacy.long.body"].matchAll(/(\d+) months/g)) expect(allowed.has(Number(match[1])), match[0]).toBe(true);
  });
  it("FR-32: the notice names the proposed periods exactly as the settings file has them, and says that they are a proposal and switched off", () => {
    const body = en["privacy.long.body"];
    expect(body).toMatch(/^Not decided yet: /);
    expect(body).toContain("No dormitory has confirmed a period.");
    expect(body).toContain("They are switched off until the organisation that runs the system switches them on, and their periods are only a proposal:");
    const months = SETTINGS.retentionMonths;
    expect(body).toContain(`lines of the security log, ${months.securityEvents} months`);
    expect(body).toContain(`notifications, ${months.notifications} months`);
    expect(body).toContain(`an application for a room, ${months.applicationsDecided} months after the decision, or ${months.applicationsUndecided} months after it was sent when it was never decided`);
    expect(body).toContain(`a registered guest visit, ${months.registeredVisits} months after the day of the visit`);
    expect(body).toContain(`a student who left is anonymised ${months.formerStudents} months after the last stay ended`);
    expect(body).toContain(`the photos of a fault report, ${months.reportPhotos} months after the report was closed`);
    expect(body).toContain(`a closed fault report with its history and messages, ${months.closedReports} months after it was closed`);
    // The same numbers, in the same order, in Lithuanian and in Russian.
    const numbers = (text: string) => [...text.matchAll(/\d+/g)].map((match) => Number(match[0]));
    expect(numbers(body)).toEqual([12, 6, 6, 12, 12, 12, 12, 36]);
    expect(numbers(lt["privacy.long.body"])).toEqual(numbers(body));
    expect(numbers(ru["privacy.long.body"])).toEqual(numbers(body));
    expect(lt["privacy.long.body"]).toMatch(/^Dar nenuspręsta: /);
    expect(ru["privacy.long.body"]).toMatch(/^Ещё не решено: /);
  });
  it("FR-32: the notice names what was added since the first draft: events, roles, documents, fines, cleaning, the home address, further contacts and the waiting list", () => {
    const text = (id: string) => PRIVACY_SECTIONS.find((section) => section.id === id)!.points.map((point) => en[point]).join(" ");
    const points = PRIVACY_SECTIONS.find((section) => section.id === "what")!.points;
    for (const point of ["privacy.what.events", "privacy.what.roles", "privacy.what.documents", "privacy.what.fines", "privacy.what.cleaning"] as const) {
      expect(points, point).toContain(point);
      for (const texts of [lt, ru]) expect(texts[point]?.trim().length, point).toBeGreaterThan(40);
    }
    for (const word of ["Events:", "take a place", "Community roles:", "event organiser, floor representative or council member", "confirmed the rules", "the name you typed", "residence confirmation", "Fines:", "If you appeal", "complaint about the cleaning", "request for supplies",
      "up to three emergency contacts", "a home address", "usually in your room", "welcome cards", "first-week checklist", "waiting list", "withdraw the application"]) expect(text("what"), word).toContain(word);
    for (const word of ["your emergency contacts and your home address", "never the emergency contacts or the home address", "the fines and the appeals", "the community roles", "never who proposed it and never who comes", "the events with the name of the person who proposed each one", "when you are usually in your room"]) expect(text("read"), word).toContain(word);
    // What the notice says about the two new encrypted fields is what the code does: the same logged look as the telephone number.
    const students = read("lib/server/students.ts");
    expect(students).toContain("users.homeAddress.");
    expect(students).toContain("users.emergencyMore.");
    // Three parts stay open: no lawyer has checked the notice, and the tool cannot write them.
    expect([...PRIVACY_TO_FILL_IN]).toEqual(["who", "long", "rights"]);
    expect(en["privacy.draft"]).toMatch(/not been checked by a lawyer/);
  });
  it("SEC-17: every section has a title and its texts in both languages, and every text of the notice is shown", () => {
    const shown = new Set<string>(["privacy.title", "privacy.draft"]);
    for (const section of PRIVACY_SECTIONS) {
      const title = `privacy.${section.id}.title`;
      expect(has(title), title).toBe(true);
      shown.add(title);
      expect(section.points.length, section.id).toBeGreaterThan(0);
      for (const point of section.points) {
        expect(has(point), point).toBe(true);
        expect(point.startsWith(`privacy.${section.id}.`), point).toBe(true);
        shown.add(point);
      }
    }
    for (const key of keysWith("privacy.")) expect(shown.has(key), key).toBe(true);
    expect(privacyPage).toContain("t(`privacy.${section.id}.title` as MessageKey)");
  });
  it("SEC-17: it names what is stored, who reads it, where it is kept and what is in the browser, as the data inventory has it", () => {
    const text = (id: string) => PRIVACY_SECTIONS.find((section) => section.id === id)!.points.map((point) => en[point]).join(" ");
    for (const word of ["e-mail address", "password", "hash", "telephone number", "emergency contact", "encrypted", "photo", "messages", "history", "Rent", "security log", "network address", "Guests", "Keys", "Incidents"]) expect(text("what"), word).toContain(word); // the last three added on 2026-12-08 (Group D)
    for (const word of ["administrators", "technician", "warden", "Other students", "typing a reason", "Every look is recorded", "the guests", "the incidents", "fees for replaced keys"]) expect(text("read"), word).toContain(word); // the last three added on 2026-12-08 (Group D)
    expect(text("where")).toMatch(/Appwrite Cloud in Frankfurt, Germany/);
    expect(text("browser")).toMatch(/One cookie/);
    expect(text("browser")).toMatch(/no advertising and no tracking/);
    // What is said about removal is what the daily job does today, and nothing more.
    expect(text("long")).toMatch(/nothing is removed by itself, with two exceptions/);
    // The emergency contact is data of a third person: the notice says so (docs/data-inventory.md asks for it).
    expect(text("other")).toMatch(/data about somebody else/);
    // So is the name of a guest (Group D, 2026-12-08).
    expect(text("other")).toMatch(/name of a guest is data about somebody else too/);
    // The inventory is the source: the facts quoted above are in it.
    const inventory = read("docs/data-inventory.md");
    for (const fact of ["Appwrite Cloud, Frankfurt region", "one httpOnly session cookie", "a keyed hash of the network address, never the address", "stored encrypted"]) expect(inventory, fact).toContain(fact);
  });
});
