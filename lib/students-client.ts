/**
 * Browser-side data layer for students and profiles. Every function calls
 * one of the application's own server routes; the server decides what the
 * signed-in user may see and do (lib/students.ts).
 */
import { api } from "./api";
import type { EmergencyContact, OwnProfileInput, StudentRow } from "./students";
import type { NoteView, OwnProfile, StudentDetails, StudentsData } from "./server/students"; // types only - no server code is bundled

export type { NoteView, OwnProfile, StudentDetails, StudentRow, StudentsData };

export type NewStudentForm = {
  name: string; studentNumber: string; email: string; password: string; phone: string | null; university: string | null;
  preferredLanguage: "en" | "lt" | null; roomId: string | null; bedId: string | null; startDate: string | null; endDate: string | null;
};
/** The same form with an invitation e-mail in place of a typed password (Group G, item 30). */
export type InvitedStudentForm = Omit<NewStudentForm, "password"> & { invite: true };

const base = "/api/students";
const at = (id: string, rest = "") => `${base}/${encodeURIComponent(id)}${rest}`;

export const fetchStudents = () => api<StudentsData>(base);
export const addStudent = async (input: NewStudentForm | InvitedStudentForm) => (await api<{ student: { id: string; name: string; email: string; invitationSent?: boolean } }>(base, { method: "POST", body: input })).student;
/** Send the invitation e-mail to one student again (Group G, item 30). */
export const inviteStudent = (id: string) => api<{ invitationSent: boolean }>(at(id, "/invite"), { method: "POST", body: {} });
/** Check a file of students and, with line numbers, make those students (at most five at a time). */
export const importStudents = (csv: string, create?: number[]) => api<import("./student-import").ImportCheck>(`${base}/import`, { method: "POST", body: create ? { csv, create } : { csv } });
export const fetchStudent = (id: string) => api<StudentDetails>(at(id));

/** Ask to see a student's telephone and emergency contact. The reason is recorded and the student can read it. */
export const showContact = async (id: string, reason: string) =>
  (await api<{ contact: { phone: string | null; emergency: EmergencyContact | null; moreContacts: EmergencyContact[]; homeAddress: string | null } }>(at(id, "/contact"), { method: "POST", body: { reason } })).contact;

export const saveNote = async (id: string, text: string) => (await api<{ note: NoteView }>(at(id, "/notes"), { method: "POST", body: { text } })).note;
/** "Message student": the student reads the text under Notifications; it is kept on the student's page as an internal note. */
export const messageStudent = async (id: string, text: string) => (await api<{ note: NoteView }>(at(id, "/message"), { method: "POST", body: { text } })).note;
/** Correct a student's name, student ID and university. All three are sent; an empty student ID or university is sent as null. */
export const editStudent = (id: string, input: { name: string; studentNumber: string | null; university: string | null }) =>
  api<{ changed: string[] }>(at(id), { method: "PATCH", body: { action: "edit", ...input } });
export const suspendStudent =(id: string, suspended: boolean, reason: string | null) => api<{ status: string }>(at(id), { method: "PATCH", body: { action: "suspend", suspended, reason } });
export const setStartingPassword = (id: string, password: string) => api<{ mustChangePassword: boolean }>(at(id), { method: "PATCH", body: { action: "password", password } });
export const moveStudent = (id: string, roomId: string, bedId: string | null) => api<unknown>(at(id), { method: "PATCH", body: { action: "move", roomId, bedId } });

export const fetchProfile = async () => (await api<{ profile: OwnProfile }>("/api/profile")).profile;
export const saveProfile = async (input: OwnProfileInput) => (await api<{ profile: OwnProfile }>("/api/profile", { method: "PATCH", body: input })).profile;

/** Change one's own password. Every session of the account ends afterwards, this one too. */
export const changePassword = (current: string, next: string) => api<{ changed: boolean }>("/api/auth/password", { method: "POST", body: { current, next } });
