import { redirect } from "next/navigation";

/**
 * The old sign-in address. Since Phase 1 of the upgrade there is one sign-in
 * box for everybody, on the first screen; an old bookmark is sent there.
 */
export default function LoginPage() {
  redirect("/");
}
