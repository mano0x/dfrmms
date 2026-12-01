"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ApiError, api } from "./api";
import type { Role } from "./maintenance";

export type AuthUser = {
  uid: string;
  email: string;
  name: string;
  role: Role;
  dormitory: string | null;
  roomNumber: string | null;
  specialization: string | null;
  /** The name of the dormitory a warden runs; null for everybody else. */
  wardenDormitory: string | null;
  /** True while the person still has a starting password that somebody else typed. */
  mustChangePassword: boolean;
};

interface AuthContextType {
  user: AuthUser | null;
  role: Role | null;
  loading: boolean;
  /** Ask the server again who is signed in (after sign-in, for example). */
  refresh: () => Promise<AuthUser | null>;
  /**
   * Ask the server again, quietly: the answer replaces what the page knows
   * only when it differs. When the server cannot be asked, the page keeps
   * what it knows and this answers `undefined`.
   */
  recheck: () => Promise<AuthUser | null | undefined>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  role: null,
  loading: true,
  refresh: async () => null,
  recheck: async () => undefined,
  signOut: async () => {},
});

/** The same account with the same role and the same details: nothing a page shows would change. */
const sameUser = (a: AuthUser | null, b: AuthUser | null): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Who is signed in. The answer always comes from the server (/api/auth/me),
 * which reads the httpOnly session cookie; the role shown here is only for
 * choosing what to display - every action is authorised again on the server.
 */
/**
 * Ask the server who is signed in. When the server answers that it could
 * not check the session just now (503), ask once more after a moment,
 * instead of treating a signed-in person as signed out.
 */
async function whoIsSignedIn(): Promise<AuthUser | null> {
  try {
    return (await api<{ user: AuthUser | null }>("/api/auth/me")).user;
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 503) throw err;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return (await api<{ user: AuthUser | null }>("/api/auth/me")).user;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const current = await whoIsSignedIn();
      setUser(current);
      return current;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const recheck = useCallback(async () => {
    try {
      const current = await whoIsSignedIn();
      setUser((before) => (sameUser(before, current) ? before : current));
      return current;
    } catch {
      // The server could not be asked. Nobody is signed out because of that: every action is checked on the server anyway.
      return undefined;
    }
  }, []);

  const signOut = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null);
  }, []);

  // Ask the server once, when the application loads.
  useEffect(() => {
    let active = true;
    whoIsSignedIn()
      .then((current) => { if (active) setUser(current); })
      .catch(() => { if (active) setUser(null); })
      .finally(() => { if (active) setLoading(false); });
    return () => {
      active = false;
    };
  }, []);

  // Ask again when the tab is shown again. The account can change while a tab is in the background (signed out, or
  // somebody else signed in, in another tab); the page must not go on with the name and the role of the account before.
  useEffect(() => {
    const onShown = () => {
      if (document.visibilityState === "visible") void recheck();
    };
    document.addEventListener("visibilitychange", onShown);
    return () => document.removeEventListener("visibilitychange", onShown);
  }, [recheck]);

  return (
    <AuthContext.Provider value={{ user, role: user?.role ?? null, loading, refresh, recheck, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
