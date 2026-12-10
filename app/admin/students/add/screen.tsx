"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { errorMessage } from "@/lib/reports";
import { fetchAccommodation, type Accommodation } from "@/lib/rooms";
import { invitedStudentSchema, newStudentSchema, placementProblem } from "@/lib/students";
import { addStudent } from "@/lib/students-client";
import { Alert, AppShell, Card, Field, Icon, LoadingScreen, Spinner, btn, inputCls, selectCls } from "@/components/ui";

const checkCls = "h-5 w-5 accent-black";

/**
 * Add a student (Phase 3 of the upgrade), laid out as in the owner's
 * prototype (docs/prototype/admin, "phase3-add-student").
 *
 * The prototype sends an invitation e-mail; that is parked. Here the
 * administrator types a starting password, and the student must choose
 * their own at the first sign-in (decision D54). Only free beds are offered;
 * the server checks the bed again when it saves.
 */
export default function AddStudentScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t } = useWords();
  const [data, setData] = useState<Accommodation | null>(null);
  const [name, setName] = useState("");
  const [studentNumber, setStudentNumber] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [university, setUniversity] = useState("");
  const [language, setLanguage] = useState("");
  const [dormitoryId, setDormitoryId] = useState("");
  const [bed, setBed] = useState(""); // "<room ID>|<bed ID>"
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [password, setPassword] = useState("");
  // Group G, item 30: an invitation e-mail in place of a typed password.
  const [invite, setInvite] = useState(false);
  const [another, setAnother] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ id: string; name: string; email: string; invitationSent?: boolean } | null>(null);

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  useEffect(() => {
    if (!user || role !== "admin") return;
    fetchAccommodation().then(setData).catch(() => setError(t("rooms.loadError")));
  }, [user, role, t]);

  if (loading || !user || role !== "admin") return <LoadingScreen label={t("students.loading")} />;

  const dormitories = (data?.dormitories ?? []).filter((d) => d.active);
  /** The free beds of the chosen dormitory: only rooms that take residents, only beds nobody has. */
  const freeBeds = (data?.rooms ?? [])
    .filter((room) => room.dormitoryId === dormitoryId && room.status === "available" && room.occupiedToday < room.beds.length)
    .flatMap((room) => room.beds.filter((b) => b.state === "free").map((b) => ({ value: `${room.id}|${b.id}`, label: t("addstudent.bed.option", { room: room.number, letter: b.letter }) })));

  const clear = () => {
    setName(""); setStudentNumber(""); setEmail(""); setPhone(""); setUniversity(""); setBed(""); setPassword(""); setError("");
  };

  const submit = async () => {
    const [roomId, bedId] = bed ? bed.split("|") : [null, null];
    const input = {
      name, studentNumber, email, password, phone: phone.trim() || null, university: university.trim() || null,
      preferredLanguage: (language || null) as "en" | "lt" | null, roomId, bedId, startDate: roomId ? startDate || data?.today || null : null, endDate: roomId ? endDate || null : null,
    };
    const { password: typed, ...rest } = input;
    const body = invite ? { ...rest, invite: true as const } : { ...rest, password: typed };
    // The same rules as on the server, so a slip is shown before anything is sent.
    const parsed = invite ? invitedStudentSchema.safeParse(body) : newStudentSchema.safeParse(body);
    const problem = parsed.success ? placementProblem(input) : parsed.error.issues[0]?.message ?? "";
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const student = await addStudent(body);
      fetchAccommodation().then(setData).catch(() => {});
      clear();
      // The confirmation is shown; with "Add another student" ticked the empty form stays below it.
      setDone(student);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell role="admin" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <Link href="/admin/students" className="inline-flex min-h-11 items-center text-sm font-medium text-ink-2 underline underline-offset-4 hover:text-ink">
        {t("students.back")}
      </Link>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink">{t("addstudent.title")}</h1>
      <p className="mt-1 text-sm text-muted">{t("addstudent.subtitle")}</p>

      <div className="mt-6 grid gap-5 lg:grid-cols-3">
        <Card className="p-5 sm:p-6 lg:col-span-2">
          {done && (
            <div role="status" className="mb-6 rounded-xl border border-ink p-4">
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-on-brand"><Icon.Check width={18} height={18} /></span>
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-ink">{t("addstudent.done", { name: done.name })}</h2>
                  <p className="mt-1 break-words text-sm text-ink-2">{done.invitationSent === undefined ? t("addstudent.done.signin", { email: done.email }) : t(done.invitationSent ? "addstudent.done.invited" : "addstudent.done.notInvited", { email: done.email })}</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href={`/admin/students/${encodeURIComponent(done.id)}`} className={btn.primary}>{t("addstudent.done.open")}</Link>
                {!another && <button type="button" className={btn.secondary} onClick={() => setDone(null)}>{t("addstudent.done.another")}</button>}
                <Link href="/admin/students" className={btn.secondary}>{t("students.back")}</Link>
              </div>
            </div>
          )}

          {(!done || another) && (
            <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); if (!busy) submit(); }}>
              <section className="space-y-4">
                <h2 className="text-base font-semibold text-ink">{t("addstudent.s1")}</h2>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  <Field label={t("addstudent.name")} required htmlFor="st-name">
                    <input id="st-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" className={inputCls} />
                  </Field>
                  <Field label={t("addstudent.studentId")} required htmlFor="st-number" hint={t("addstudent.studentId.hint")}>
                    <input id="st-number" value={studentNumber} onChange={(e) => setStudentNumber(e.target.value)} maxLength={20} autoComplete="off" className={inputCls} />
                  </Field>
                  <Field label={t("addstudent.email")} required htmlFor="st-email" hint={t("addstudent.email.hint")}>
                    <input id="st-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={320} autoComplete="off" className={inputCls} />
                  </Field>
                  <Field label={t("addstudent.phone")} htmlFor="st-phone" hint={t("addstudent.phone.hint")}>
                    <input id="st-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={24} autoComplete="off" className={inputCls} />
                  </Field>
                  <Field label={t("addstudent.university")} htmlFor="st-university">
                    <input id="st-university" value={university} onChange={(e) => setUniversity(e.target.value)} maxLength={80} className={inputCls} />
                  </Field>
                  <Field label={t("addstudent.language")} htmlFor="st-language">
                    <select id="st-language" value={language} onChange={(e) => setLanguage(e.target.value)} className={selectCls}>
                      <option value="">{t("addstudent.language.choose")}</option>
                      <option value="en">{t("lang.en")}</option>
                      <option value="lt">{t("lang.lt")}</option>
                    </select>
                  </Field>
                </div>
              </section>

              <section className="space-y-4">
                <h2 className="text-base font-semibold text-ink">{t("addstudent.s2")}</h2>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  <Field label={t("addstudent.dormitory")} htmlFor="st-dormitory">
                    <select id="st-dormitory" value={dormitoryId} onChange={(e) => { setDormitoryId(e.target.value); setBed(""); }} className={selectCls}>
                      <option value="">{t("addstudent.dormitory.choose")}</option>
                      {dormitories.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                  </Field>
                  <Field label={t("addstudent.bed")} htmlFor="st-bed" hint={dormitoryId && freeBeds.length === 0 ? t("addstudent.bed.none") : undefined}>
                    <select id="st-bed" value={bed} onChange={(e) => setBed(e.target.value)} disabled={!dormitoryId} className={selectCls}>
                      <option value="">{t("addstudent.bed.choose")}</option>
                      {freeBeds.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                    </select>
                  </Field>
                  <Field label={t("addstudent.moveIn")} htmlFor="st-start">
                    <input id="st-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} min={data?.today} disabled={!bed} className={inputCls} />
                  </Field>
                  <Field label={t("addstudent.contractEnds")} htmlFor="st-end">
                    <input id="st-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} min={startDate || data?.today} disabled={!bed} className={inputCls} />
                  </Field>
                </div>
                <p className="text-xs text-muted">{t("addstudent.bedNote")}</p>
              </section>

              <section className="space-y-4">
                <h2 className="text-base font-semibold text-ink">{t("addstudent.s3")}</h2>
                <label htmlFor="st-invite" className="flex min-h-11 items-center gap-3 text-sm text-ink">
                  <input id="st-invite" type="checkbox" checked={invite} onChange={(e) => setInvite(e.target.checked)} className={checkCls} />
                  {t("addstudent.invite")}
                </label>
                {invite ? (
                  <p className="text-xs text-muted">{t("addstudent.invite.note")}</p>
                ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("addstudent.password")} required htmlFor="st-password" hint={t("addstudent.password.hint")}>
                    <input id="st-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={128} className={inputCls} />
                  </Field>
                </div>
                )}
                <label htmlFor="st-another" className="flex min-h-11 items-center gap-3 text-sm text-ink">
                  <input id="st-another" type="checkbox" checked={another} onChange={(e) => setAnother(e.target.checked)} className={checkCls} />
                  {t("addstudent.another")}
                </label>
              </section>

              {error && <Alert tone="error">{error}</Alert>}

              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={busy} className={btn.primary}>
                  {busy ? <><Spinner /> {t("rooms.working")}</> : t("addstudent.submit")}
                </button>
                <Link href="/admin/students" className={btn.secondary}>{t("addroom.cancel")}</Link>
              </div>
            </form>
          )}
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{t("addstudent.next.title")}</h2>
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm leading-6 text-ink-2">
              <li>{t("addstudent.next.1")}</li>
              <li>{t("addstudent.next.2")}</li>
              <li>{t("addstudent.next.3")}</li>
              <li>{t("addstudent.next.4")}</li>
            </ol>
          </Card>
          <Card className="p-5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{t("addroom.checks.title")}</h2>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-6 text-ink-2">
              <li>{t("addstudent.checks.1")}</li>
              <li>{t("addstudent.checks.2")}</li>
              <li>{t("addstudent.checks.3")}</li>
            </ul>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
