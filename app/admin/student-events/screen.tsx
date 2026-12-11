"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { EventsBoard } from "@/components/EventsBoard";
import { OfficeCommunityRoles } from "@/components/CommunityRoles";
import { useAuth } from "@/lib/AuthContext";
import { useWords } from "@/lib/LanguageContext";
import { AppShell, LoadingScreen } from "@/components/ui";

/** The administrator's page "Events" (Group G, item 28): the board of components/EventsBoard.tsx. */
export default function AdminEventsScreen() {
  const { user, role, loading, signOut } = useAuth();
  const router = useRouter();
  const { t } = useWords();
  useEffect(() => {
    if (!loading && (!user || role !== "admin")) router.push("/");
  }, [user, role, loading, router]);
  if (loading || !user || role !== "admin") return <LoadingScreen label={t("dormEvents.loading")} />;
  return (
    <AppShell role="admin" name={user.name || user.email} onSignOut={() => signOut().then(() => router.push("/"))}>
      <EventsBoard role="admin" />
      {/* Community roles (docs/community-roles.md): an approved event organiser publishes without a review. */}
      <OfficeCommunityRoles />
    </AppShell>
  );
}
