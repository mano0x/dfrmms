"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { errorMessage } from "@/lib/reports";
import { HOME_ADDRESS_MAX, MORE_CONTACTS_MAX, VISIT_NOTIFY_VALUES, ownProfileInputSchema, type EmergencyContact, type VisitNotify } from "@/lib/students";
import { VISIT_DAYS, VISIT_PARTS, slotOf } from "@/lib/visit-slots";
import { fetchProfile, saveProfile, type OwnProfile } from "@/lib/students-client";
import { Alert, AppShell, Card, Field, LoadingScreen, PageHeader, Spinner, btn, inputCls, selectCls } from "@/components/ui";
import { MoveOutCard } from "@/components/MoveOut";
import { MyCommunityRoles } from "@/components/CommunityRoles";

const checkCls = "h-5 w-5 accent-black";
type Contact = EmergencyContact;
const EMPTY_CONTACT: Contact = { name: "", phone: "", relation: "" };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-1.5 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words font-medium text-ink">{children}</dd>
    </div>
  );
}

/**
 * My profile (Phase 3 of the upgrade): what the dormitory office knows
 * about the student, and what the student decides themselves.
 *
 * The student changes their telephone, their emergency contact and how a
 * repair visit should go. Name, e-mail address, student ID, room and bed are
 * shown and cannot be changed here; the server reads none of them from this
 * page (/api/profile). A roommate appears as a name and nothing else.
 */
export default function ProfileScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t } = useWords();
  const [profile, setProfile] = useState<OwnProfile | null>(null);
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [phone, setPhone] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [relation, setRelation] = useState("");
  const [enter, setEnter] = useState(false);
  const [bestTime, setBestTime] = useState("");
  // The "partly" rows of 11 December 2026 (docs/partly-plan.md), items 7 and 4.
  const [slots, setSlots] = useState<string[]>([]);
  const [homeAddress, setHomeAddress] = useState("");
  const [more, setMore] = useState<Contact[]>([EMPTY_CONTACT, EMPTY_CONTACT]);
  const [notify, setNotify] = useState<VisitNotify>("app");

  useEffect(() => {
    if (!loading && (!user || role !== "student")) router.push("/");
  }, [user, role, loading, router]);

  /** Fill the form from what the server holds. */
  const show = (value: OwnProfile) => {
    setProfile(value);
    setPhone(value.phone ?? "");
    setContactName(value.emergency?.name ?? "");
    setContactPhone(value.emergency?.phone ?? "");
    setRelation(value.emergency?.relation ?? "");
    setEnter(value.visit.entryWhenOut);
    setBestTime(value.visit.bestVisitTime ?? "");
    setNotify(value.visit.visitNotify ?? "app");
    setSlots(value.visit.visitSlots);
    setHomeAddress(value.homeAddress ?? "");
    setMore(Array.from({ length: MORE_CONTACTS_MAX }, (_, i) => value.moreContacts[i] ?? EMPTY_CONTACT));
  };

  useEffect(() => {
    if (!user || role !== "student") return;
    fetchProfile().then(show).catch(() => setNote({ tone: "error", text: t("profile.loadError") }));
  }, [user, role, t]);

  if (loading || !user || role !== "student") return <LoadingScreen label={t("profile.loading")} />;

  const save = async () => {
    const hasContact = contactName.trim() || contactPhone.trim() || relation.trim();
    const input = {
      phone: phone.trim() || null,
      emergency: hasContact ? { name: contactName, phone: contactPhone, relation } : null,
      entryWhenOut: enter,
      bestVisitTime: bestTime.trim() || null,
      visitNotify: notify,
      visitSlots: slots,
      homeAddress: homeAddress.trim() || null,
      // A further contact counts when anything is typed into it; the server checks each like the first one.
      moreContacts: more.filter((c) => c.name.trim() || c.phone.trim() || c.relation.trim()),
    };
    // The same rules as on the server, so a slip is shown before anything is sent.
    const parsed = ownProfileInputSchema.safeParse(input);
    if (!parsed.success) {
      setNote({ tone: "error", text: parsed.error.issues[0]?.message ?? "" });
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      show(await saveProfile(input));
      setNote({ tone: "success", text: t("profile.saved") });
    } catch (err) {
      setNote({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const setContact = (index: number, key: keyof Contact, value: string) => setMore((now) => now.map((c, i) => (i === index ? { ...c, [key]: value } : c)));
  const none = <span className="font-normal text-muted">{t("student.none")}</span>;

  return (
    <AppShell role="student" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader title={t("profile.title")} subtitle={t("profile.subtitle")} />

      {note && <div className="mb-5"><Alert tone={note.tone}>{note.text}</Alert></div>}

      {profile && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-5">
            <Card className="p-5">
              <h2 className="text-base font-semibold text-ink">{t("profile.personal")}</h2>
              <dl className="mt-3">
                <Row label={t("student.row.name")}>{profile.name}</Row>
                <Row label={t("student.row.studentId")}>{profile.studentNumber ?? none}</Row>
                <Row label={t("student.row.email")}>{profile.email}</Row>
                <Row label={t("student.row.university")}>{profile.university ?? none}</Row>
              </dl>
              <p className="mt-2 text-xs text-muted">{t("profile.fixed")}</p>
            </Card>

            <Card className="p-5">
              <h2 className="text-base font-semibold text-ink">{t("profile.home")}</h2>
              {!profile.home ? (
                <p className="mt-3 text-sm text-ink-2">{t("profile.home.none")}</p>
              ) : (
                <dl className="mt-3">
                  <Row label={t("student.row.dormitory")}>{profile.home.dormitoryName}</Row>
                  <Row label={t("student.row.room")}>{profile.home.roomNumber}</Row>
                  <Row label={t("student.row.bed")}>{profile.home.bedLetter ?? <span className="font-normal text-muted">{t("profile.bed.none")}</span>}</Row>
                  <Row label={t("profile.row.roomType")}>{profile.home.roomTypeName || none}</Row>
                  <Row label={t("profile.row.roommates")}>{profile.home.roommates.length ? profile.home.roommates.join(", ") : <span className="font-normal text-muted">{t("profile.roommates.none")}</span>}</Row>
                </dl>
              )}
            </Card>

            {/* "I am moving out": the student gives the day, the office confirms or refuses (lib/move-out.ts). Shown only to a student with a room. */}
            <MoveOutCard />

            {/* Community roles (docs/community-roles.md): what the student holds or asked for, and a form to ask. */}
            <MyCommunityRoles />

            {/* What the warden recorded about the student (Group D, item 13). The page has no tab: it is opened from here and from a notification. */}
            <Card className="p-5">
              <h2 className="text-base font-semibold text-ink">{t("profile.incidents.title")}</h2>
              <p className="mt-2 text-sm text-ink-2">{t("profile.incidents.body")}</p>
              <Link href="/student/incidents" className={`${btn.secondary} mt-3`}>{t("profile.incidents.open")}</Link>
            </Card>

            <Card className="p-5">
              <h2 className="text-base font-semibold text-ink">{t("profile.reports")}</h2>
              <dl className="mt-3 grid grid-cols-3 gap-3 text-center">
                {([["profile.reports.total", profile.reports.total], ["profile.reports.unfinished", profile.reports.unfinished], ["profile.reports.finished", profile.reports.finished]] as const).map(([key, value]) => (
                  <div key={key} className="rounded-lg border border-line p-3">
                    <dt className="text-xs text-muted">{t(key)}</dt>
                    <dd className="mt-0.5 text-xl font-bold tabular-nums text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
            </Card>

            <Card className="p-5">
              <h2 className="text-base font-semibold text-ink">{t("profile.password")}</h2>
              <Link href="/change-password" className={`${btn.secondary} mt-3`}>{t("profile.password.link")}</Link>
            </Card>
          </div>

          <Card className="h-fit p-5">
            <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); if (!busy) save(); }}>
              <section className="space-y-4">
                <h2 className="text-base font-semibold text-ink">{t("profile.contact")}</h2>
                <Field label={t("profile.phone")} htmlFor="my-phone">
                  <input id="my-phone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={24} className={inputCls} />
                </Field>
                <fieldset className="space-y-4">
                  <legend className="text-sm font-semibold text-ink">{t("profile.emergency")}</legend>
                  <p className="text-xs text-muted">{t("profile.emergency.hint")}</p>
                  <Field label={t("profile.emergency.name")} htmlFor="em-name">
                    <input id="em-name" value={contactName} onChange={(e) => setContactName(e.target.value)} maxLength={80} className={inputCls} />
                  </Field>
                  <Field label={t("profile.emergency.phone")} htmlFor="em-phone">
                    <input id="em-phone" type="tel" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} maxLength={24} className={inputCls} />
                  </Field>
                  <Field label={t("profile.emergency.relation")} htmlFor="em-relation">
                    <input id="em-relation" value={relation} onChange={(e) => setRelation(e.target.value)} maxLength={40} className={inputCls} />
                  </Field>
                </fieldset>
                {more.map((contact, i) => (
                  <fieldset key={i} className="space-y-4">
                    <legend className="text-sm font-semibold text-ink">{t("profile.emergency.more", { n: i + 2 })}</legend>
                    <Field label={t("profile.emergency.name")} htmlFor={`em-name-${i}`}>
                      <input id={`em-name-${i}`} value={contact.name} onChange={(e) => setContact(i, "name", e.target.value)} maxLength={80} className={inputCls} />
                    </Field>
                    <Field label={t("profile.emergency.phone")} htmlFor={`em-phone-${i}`}>
                      <input id={`em-phone-${i}`} type="tel" value={contact.phone} onChange={(e) => setContact(i, "phone", e.target.value)} maxLength={24} className={inputCls} />
                    </Field>
                    <Field label={t("profile.emergency.relation")} htmlFor={`em-relation-${i}`}>
                      <input id={`em-relation-${i}`} value={contact.relation} onChange={(e) => setContact(i, "relation", e.target.value)} maxLength={40} className={inputCls} />
                    </Field>
                  </fieldset>
                ))}
                <Field label={t("profile.homeAddress")} htmlFor="home-address" hint={t("profile.homeAddress.hint")}>
                  <input id="home-address" value={homeAddress} onChange={(e) => setHomeAddress(e.target.value)} maxLength={HOME_ADDRESS_MAX} autoComplete="street-address" className={inputCls} />
                </Field>
                <p className="rounded-lg border border-line-strong bg-surface-2 px-3.5 py-2.5 text-sm text-ink-2">{t("profile.privacy")}</p>
              </section>

              <section className="space-y-4">
                <h2 className="text-base font-semibold text-ink">{t("profile.visit")}</h2>
                <label htmlFor="visit-enter" className="flex min-h-11 items-center gap-3 text-sm text-ink">
                  <input id="visit-enter" type="checkbox" checked={enter} onChange={(e) => setEnter(e.target.checked)} className={checkCls} />
                  {t("profile.visit.enter")}
                </label>
                <Field label={t("profile.visit.bestTime")} htmlFor="visit-time" hint={t("profile.visit.bestTime.hint")}>
                  <input id="visit-time" value={bestTime} onChange={(e) => setBestTime(e.target.value)} maxLength={80} className={inputCls} />
                </Field>
                <fieldset>
                  <legend className="text-sm font-medium text-ink">{t("slots.title")}</legend>
                  <p className="mt-1 text-xs text-muted">{t("slots.hint")}</p>
                  <div className="mt-2 overflow-x-auto">
                    <table className="text-sm">
                      <thead>
                        <tr><th className="pr-3 text-left font-medium text-ink-2"><span className="sr-only">{t("slots.day")}</span></th>{VISIT_PARTS.map((part) => <th key={part} className="px-2 pb-1 text-center text-xs font-medium text-ink-2">{t(`slots.part.${part}`)}</th>)}</tr>
                      </thead>
                      <tbody>
                        {VISIT_DAYS.map((day) => (
                          <tr key={day}>
                            <th scope="row" className="pr-3 text-left font-medium text-ink">{t(`cleaning.day.${day}`)}</th>
                            {VISIT_PARTS.map((part) => {
                              const slot = slotOf(day, part);
                              return (
                                <td key={part} className="px-2 text-center">
                                  <label className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
                                    <input type="checkbox" className={checkCls} checked={slots.includes(slot)} onChange={(e) => setSlots((now) => (e.target.checked ? [...now, slot] : now.filter((s) => s !== slot)))} aria-label={`${t(`cleaning.day.${day}`)}, ${t(`slots.part.${part}`)}`} />
                                  </label>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </fieldset>
                <Field label={t("profile.visit.notify")} htmlFor="visit-notify" hint={t("profile.visit.notify.hint")}>
                  <select id="visit-notify" value={notify} onChange={(e) => setNotify(e.target.value as VisitNotify)} className={selectCls}>
                    {VISIT_NOTIFY_VALUES.map((value) => <option key={value} value={value}>{t(`student.notify.${value}`)}</option>)}
                  </select>
                </Field>
              </section>

              <button type="submit" disabled={busy} className={btn.primary}>
                {busy ? <><Spinner /> {t("rooms.working")}</> : t("profile.save")}
              </button>
            </form>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
