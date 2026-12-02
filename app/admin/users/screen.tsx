"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, api } from "@/lib/api";
import { fetchAccommodation } from "@/lib/rooms";
import { useAuth } from "@/lib/AuthContext";
import { firstError, newUserSchema } from "@/lib/maintenance";
import { isRole, wardenDormitoryProblem } from "@/lib/roles";
import { useWords } from "@/lib/LanguageContext";
import { Alert, AppShell, Card, Field, Icon, LoadingScreen, PageHeader, Spinner, btn, cx, inputCls, selectCls } from "@/components/ui";

type UserRecord = { id: string; name: string; email: string; role: string; dormitory?: string; roomNumber?: string; specialization?: string; wardenDormitory?: string | null };

const ROLE_TONE: Record<string, string> = {
  admin: "bg-ink text-on-brand ring-ink",
  technician: "bg-surface-2 text-ink ring-line-strong",
  warden: "bg-surface-2 text-ink ring-line-strong",
  cleaner: "bg-surface-2 text-ink ring-line-strong",
  student: "bg-transparent text-ink-2 ring-line",
};
const ROLE_WORD: Record<string, string> = { admin: "Administrator", technician: "Technician", student: "Resident" };

type Translate = ReturnType<typeof useWords>["t"];

/** Where a person lives or what they do, for the list. A resident without a room, and a warden without a dormitory, say so instead of showing an empty place. */
const detailOf = (u: UserRecord, t: Translate): string => {
  if (u.role === "student") return u.dormitory ? `${u.dormitory}${u.roomNumber ? `, room ${u.roomNumber}` : ""}` : "No room";
  if (u.role === "technician") return u.specialization || "—";
  if (u.role === "warden") return u.wardenDormitory ? t("users.detail.warden", { dormitory: u.wardenDormitory }) : t("users.detail.noDormitory");
  return "—";
};

/**
 * Users: everyone who can sign in, and one "Add user" button. Administrators
 * only; the server checks the role again on every request (/api/users).
 * Until module U8 this was a tab of the fault reports page.
 */
export default function UsersPage() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t } = useWords();
  const roleWordOf = (r: string): string => (r === "warden" ? t("users.role.warden") : r === "cleaner" ? t("users.role.cleaner") : ROLE_WORD[r] ?? r);
  const [users, setUsers] = useState<UserRecord[] | null>(null);
  const [roomOptions, setRoomOptions] = useState<{ id: string; label: string }[]>([]);
  // A warden runs one dormitory, chosen from the dormitories that exist and are in use.
  const [dormitoryOptions, setDormitoryOptions] = useState<{ id: string; name: string }[]>([]);
  const [newDormitoryId, setNewDormitoryId] = useState("");
  const [loadError, setLoadError] = useState("");
  const [adding, setAdding] = useState(false);

  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState("student");
  // A resident's room is chosen from the rooms that exist; the server makes the allocation.
  const [newRoomId, setNewRoomId] = useState("");
  const [newSpec, setNewSpec] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [creating, setCreating] = useState(false);
  const [createMsg, setCreateMsg] = useState("");

  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);

  const load = () =>
    Promise.all([api<{ users: UserRecord[] }>("/api/users"), fetchAccommodation()])
      .then(([userList, accommodation]) => {
        setUsers(userList.users);
        const dormitoryName = new Map(accommodation.dormitories.map((d) => [d.id, d.name]));
        setRoomOptions(
          accommodation.rooms
            .filter((r) => r.active)
            .map((r) => ({ id: r.id, label: `${dormitoryName.get(r.dormitoryId) ?? ""}, room ${r.number} (${r.occupiedToday} of ${r.capacity} taken)` })),
        );
        setDormitoryOptions(accommodation.dormitories.filter((d) => d.active).map((d) => ({ id: d.id, name: d.name })));
        setLoadError("");
      })
      .catch(() => {
        setUsers((current) => current ?? []);
        setLoadError("The users could not be loaded. Please refresh the page.");
      });

  useEffect(() => {
    if (user && role === "admin") load();
  }, [user, role]);

  const createUser = async () => {
    const parsed = newUserSchema.safeParse({ name: newName, email: newEmail, password: newPassword, role: newRole });
    if (!parsed.success) { setCreateMsg(firstError(parsed)); return; }
    const dormitoryId = newRole === "warden" ? newDormitoryId || null : null;
    const dormitoryProblem = isRole(newRole) ? wardenDormitoryProblem(newRole, dormitoryId) : null;
    if (dormitoryProblem) { setCreateMsg(dormitoryProblem); return; }
    setCreating(true);
    setCreateMsg("");
    try {
      // The server creates the sign-in account, applies the role and saves the profile. It checks again that the caller is an administrator.
      await api("/api/users", { method: "POST", body: { ...parsed.data, roomId: newRole === "student" ? newRoomId || null : null, specialization: newSpec, dormitoryId } });
      setCreateMsg(`✓ User "${parsed.data.name}" created. They can now sign in with ${parsed.data.email}.`);
      setNewName(""); setNewEmail(""); setNewRoomId(""); setNewSpec(""); setNewPassword(""); setNewDormitoryId("");
      load();
    } catch (err) {
      setCreateMsg(err instanceof ApiError ? err.message : "Could not create the user. Please try again.");
    } finally {
      setCreating(false);
    }
  };

  if (loading || !user || role !== "admin" || users === null) return <LoadingScreen label="Loading users…" />;

  return (
    <AppShell role="admin" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <PageHeader
        title="Users"
        subtitle={`${users.length} ${users.length === 1 ? "person" : "people"} can sign in.`}
        action={
          <button type="button" className={adding ? btn.secondary : btn.primary} aria-expanded={adding} onClick={() => { setAdding(!adding); setCreateMsg(""); }}>
            {adding ? <><Icon.X width={16} height={16} /> Close</> : <><Icon.UserPlus width={16} height={16} /> Add user</>}
          </button>
        }
      />

      {loadError && <div className="mb-5"><Alert tone="error">{loadError}</Alert></div>}

      {adding && (
        <Card className="ui-fade-up mb-6 max-w-2xl p-5 sm:p-7">
          <h2 className="text-lg font-semibold text-ink">Add a user</h2>
          <p className="mt-1 text-sm text-muted">
            This creates the person&apos;s sign-in account and profile. The role is applied on the server and decides which pages they see after signing in.
          </p>
          <form className="mt-6 space-y-5" onSubmit={(e) => { e.preventDefault(); createUser(); }}>
            <Field label="Role">
              <div role="radiogroup" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {[{ value: "student", label: "Resident" }, { value: "technician", label: "Technician" }, { value: "warden", label: t("users.role.warden") }, { value: "cleaner", label: t("users.role.cleaner") }, { value: "admin", label: "Administrator" }].map((r) => (
                  <label
                    key={r.value}
                    className={cx(
                      "flex min-h-11 cursor-pointer items-center justify-center rounded-lg border px-2 py-2.5 text-center text-sm font-semibold transition focus-within:ring-4 focus-within:ring-ring",
                      newRole === r.value ? "border-brand bg-brand-soft text-brand-ink" : "border-line text-ink-2 hover:border-line-strong",
                    )}
                  >
                    <input type="radio" name="role" value={r.value} checked={newRole === r.value} onChange={() => setNewRole(r.value)} className="sr-only" />
                    {r.label}
                  </label>
                ))}
              </div>
            </Field>
            <Field label="Full name" required htmlFor="new-name">
              <input id="new-name" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={80} className={inputCls} />
            </Field>
            <Field label="Email" required htmlFor="new-email">
              <input id="new-email" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Starting password" required htmlFor="new-password" hint="At least 8 characters. Share it with the user privately.">
              <input id="new-password" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={inputCls} />
            </Field>
            {newRole === "student" && (
              <Field label="Room" htmlFor="new-room" hint="The resident lives there from today. Leave empty to give a room later, under Rooms and residents.">
                <select id="new-room" value={newRoomId} onChange={(e) => setNewRoomId(e.target.value)} className={selectCls}>
                  <option value="">No room yet</option>
                  {roomOptions.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                </select>
              </Field>
            )}
            {newRole === "warden" && (
              <Field label={t("users.wardenDormitory.label")} required htmlFor="new-dormitory" hint={t("users.wardenDormitory.hint")}>
                <select id="new-dormitory" value={newDormitoryId} onChange={(e) => setNewDormitoryId(e.target.value)} className={selectCls}>
                  <option value="">{t("users.wardenDormitory.choose")}</option>
                  {dormitoryOptions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </Field>
            )}
            {newRole === "technician" && (
              <Field label="Specialization" htmlFor="new-spec">
                <input id="new-spec" value={newSpec} onChange={(e) => setNewSpec(e.target.value)} maxLength={80} className={inputCls} />
              </Field>
            )}
            {createMsg && <Alert tone={createMsg.startsWith("✓") ? "success" : "error"}>{createMsg.replace(/^✓\s*/, "")}</Alert>}
            <button type="submit" disabled={creating} className={cx(btn.primary, "w-full py-3")}>
              {creating ? <><Spinner /> Creating…</> : <><Icon.UserPlus width={16} height={16} /> Create user</>}
            </button>
          </form>
        </Card>
      )}

      {/* On a phone each person is a card; from medium width a table. */}
      <ul className="space-y-3 md:hidden">
        {users.map((u) => (
          <li key={u.id}>
            <Card className="p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 break-words font-semibold text-ink">{u.name}</p>
                <span className={cx("inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset", ROLE_TONE[u.role] ?? ROLE_TONE.student)}>{roleWordOf(u.role)}</span>
              </div>
              <p className="mt-1 break-all text-sm text-ink-2">{u.email}</p>
              <p className="mt-1 text-xs text-muted">{detailOf(u, t)}</p>
            </Card>
          </li>
        ))}
      </ul>
      <Card className="hidden overflow-hidden md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line bg-surface-2/70 text-left text-xs font-semibold uppercase tracking-wide text-muted">
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Room, specialization or dormitory</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3 font-medium text-ink">{u.name}</td>
                <td className="px-4 py-3 text-ink-2">{u.email}</td>
                <td className="px-4 py-3">
                  <span className={cx("inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset", ROLE_TONE[u.role] ?? ROLE_TONE.student)}>{roleWordOf(u.role)}</span>
                </td>
                <td className="px-4 py-3 text-xs text-muted">{detailOf(u, t)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </AppShell>
  );
}
