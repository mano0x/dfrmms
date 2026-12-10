import type { Metadata } from "next";
import { SessionTrouble } from "@/components/SessionTrouble";
import { requirePage } from "@/lib/server/page-guard";
import Screen from "./screen";

export const metadata: Metadata = { title: "Print - DFRMMS" };

type Query = Promise<Record<string, string | string[] | undefined>>;
const one = (value: string | string[] | undefined): string => (typeof value === "string" ? value.slice(0, 40) : "");

/**
 * The server part of the student's print page (Group G, item 34): the
 * visitor's role is checked before anything is produced. Which document to
 * print comes from the address; the screen shows it only if it is among the
 * student's own documents that the server sends.
 */
export default async function Page({ searchParams }: { searchParams: Query }) {
  if ((await requirePage("/student/documents/print")).unavailable) return <SessionTrouble />;
  const query = await searchParams;
  return <Screen what={one(query.what)} id={one(query.id)} />;
}
