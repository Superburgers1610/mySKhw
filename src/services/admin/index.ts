// School admin: runs the school's classes from /admin. The real service calls the admin_* database
// functions, which check the caller is on school_admins; the mock works on a copy of the demo data
// (seedMockAdmin) and never changes the app's own store. Admins see who is in which class and their
// role, never completions.
import type { ClassTimetable } from '@/domain/schedule';
import type { ID, Role, Subject } from '@/domain/types';
import { USE_SUPABASE } from '../supabase';
import { createMockAdmin, type MockAdminSeed } from './mock';
import { createSupabaseAdmin } from './supabase';

export interface AdminClass {
  id: ID;
  name: string;
  schoolYear: string | null;
  code: string;
  archived: boolean;
  ownerName: string | null;
  students: number;
  managers: number;
  teachers: number;
  pending: number;
}

export interface AdminMember {
  userId: ID;
  name: string;
  email: string;
  role: Role;
  owner: boolean;
}

/** Someone placed in a class who hasn't signed in yet. */
export interface AdminPending {
  email: string;
  role: Role;
  owner: boolean;
}

/** A class's subject, with how many items use it (never completions). */
export type AdminSubject = Omit<Subject, 'classId'> & { items: number };

export interface AdminClassDetail {
  id: ID;
  name: string;
  schoolYear: string | null;
  code: string;
  archived: boolean;
  members: AdminMember[];
  pending: AdminPending[];
  subjects: AdminSubject[];
  timetable: ClassTimetable;
}

export interface AdminPerson {
  userId: ID;
  name: string;
  email: string;
  staff: boolean;
  admin: boolean;
  classes: { classId: ID; className: string; role: Role; owner: boolean; archived: boolean }[];
}

export interface AdminPeople {
  people: AdminPerson[];
  pending: (AdminPending & { classId: ID; className: string })[];
}

export interface AdminSettings {
  domains: string[];
  staffPattern: string | null;
  staff: string[];
  admins: string[];
}

export interface AdminLogEntry {
  at: string;
  actor: string;
  action: string;
  detail: Record<string, unknown>;
}

export type PlaceResult =
  'added' | 'updated' | 'pending' | 'notStaff' | 'staffAsStudent' | 'badDomain' | 'noClass';

export interface Placement {
  email: string;
  classId: ID;
  role: Role;
  owner: boolean;
}

/** Errors the service throws by name: the UI has a message for each. */
export type AdminError =
  | 'forbidden'
  | 'notTeacher'
  | 'lastAdmin'
  | 'noDomains'
  | 'badPattern'
  | 'badEmail'
  | 'subjectInUse';

export interface AdminService {
  amIAdmin(): Promise<boolean>;
  classes(): Promise<AdminClass[]>;
  classDetail(classId: ID): Promise<AdminClassDetail | null>;
  findPeople(query: string): Promise<AdminPeople>;
  settings(): Promise<AdminSettings>;
  log(before?: string): Promise<AdminLogEntry[]>;
  createClass(name: string, schoolYear: string): Promise<ID>;
  updateClass(classId: ID, name: string, schoolYear: string): Promise<void>;
  setArchived(classId: ID, archived: boolean): Promise<void>;
  regenerateCode(classId: ID): Promise<string>;
  setOwner(classId: ID, userId: ID): Promise<void>;
  place(p: Placement): Promise<PlaceResult>;
  placeMany(rows: Placement[]): Promise<{ email: string; classId: ID; result: PlaceResult }[]>;
  removeMember(classId: ID, userId: ID): Promise<void>;
  cancelPlacement(email: string, classId: ID): Promise<void>;
  /** The class's whole subject list, in order; removed subjects' items move to `moveTo`. */
  saveSubjects(classId: ID, subjects: Subject[], moveTo: ID | null): Promise<void>;
  /** The class's whole timetable (save_timetable, as its managers save it). */
  saveTimetable(classId: ID, timetable: ClassTimetable): Promise<void>;
  setAdmin(email: string, on: boolean): Promise<void>;
  setStaff(email: string, on: boolean): Promise<void>;
  setStaffPattern(pattern: string): Promise<void>;
  setDomains(domains: string[]): Promise<void>;
}

const mock = USE_SUPABASE ? null : createMockAdmin();
export const admin: AdminService = mock ?? createSupabaseAdmin();

/** The mock starts from the demo's classes and people (a copy; the app's data stays as it is). */
export const seedMockAdmin = (seed: MockAdminSeed) => mock?.seed(seed);
