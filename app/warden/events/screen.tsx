"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { EventsBoard } from "@/components/EventsBoard";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { AppShell, LoadingScreen } from "@/components/ui";

/** The warden's page "Events" (Group G, item 28): the board of components/EventsBoard.tsx. */
export default function WardenEventsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t } = useWords();
  useEffect(() => {
    if (!loading && (!user || role !== "warden")) router.push("/");
  }, [user, role, loading, router]);
  if (loading || !user || role !== "warden") return <LoadingScreen label={t("dormEvents.loading")} />;
  return (
    <AppShell role="warden" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <EventsBoard role="warden" />
    </AppShell>
  );
}
