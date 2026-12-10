import type { Metadata } from "next";
import { connection } from "next/server";
import type { NewHereDormitory } from "@/lib/onboarding";
import { newHereFacts } from "@/lib/server/onboarding";
import Screen from "./screen";

export const metadata: Metadata = {
  title: "New here? - DFRMMS",
  description: "The dormitories, their office times and where they are, and what to do in the first week.",
};

/**
 * "New here?" (Group G of the order of 2026-12-07, item 33; FR-UX-05). A
 * public page (PUBLIC_PAGES in lib/roles.ts): anybody may read it without
 * signing in. It shows, for each dormitory in use, its name, address, office
 * times, a map link and the welcome text an administrator writes; nothing
 * about any person. The facts are read here, on the server, for each request
 * (kept for a minute); the browser calls no address under /api.
 */
export default async function Page() {
  await connection();
  let dormitories: NewHereDormitory[] = [];
  let failed = false;
  try {
    dormitories = await newHereFacts();
  } catch {
    failed = true;
  }
  return <Screen dormitories={dormitories} failed={failed} />;
}
