/**
 * What a page is told about the person who has just signed in. The same
 * fields as the answer of the sign-in with a password alone
 * (app/api/auth/login/route.ts), for the sign-in that ends with a code
 * (app/api/auth/second-step/route.ts): the caller's own data only, read by
 * the server from its own records.
 */
import type { Role } from "../roles";
import { MUST_CHANGE_LABEL } from "../students";
import { residenceFor } from "./accommodation";
import { getProfile } from "./profiles";
import { wardenDormitoryOf } from "./wardens";

export async function signedInUser(user: { $id: string; email: string; name: string; labels?: string[] }, role: Role) {
  const [profile, residence, wardenOf] = await Promise.all([
    getProfile(user.$id),
    role === "student" ? residenceFor(user.$id) : null,
    role === "warden" ? wardenDormitoryOf(user.$id) : null,
  ]);
  return {
    uid: user.$id,
    email: user.email,
    name: user.name || profile?.name || user.email,
    role,
    dormitory: residence?.dormitoryName ?? null,
    roomNumber: residence?.roomNumber ?? null,
    specialization: profile?.specialization ?? null,
    wardenDormitory: wardenOf?.name ?? null,
    mustChangePassword: user.labels?.includes(MUST_CHANGE_LABEL) === true,
  };
}
