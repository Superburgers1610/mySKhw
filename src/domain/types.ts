// Domain model, mirroring the SQL schema. Lines marked `// +` are additions to it.
// Pure types only.

export type ID = string; // uuid-like
export type ISODate = string; // ISO-8601 UTC

export type Role = 'STUDENT' | 'STUDENT_MANAGER' | 'TEACHER';
export type ItemType = 'HOMEWORK' | 'TEST' | 'PROJECT' | 'QUIZ' | 'EVENT' | 'ANNOUNCEMENT';
export type Workload = 1 | 2 | 3 | 4 | 5;

/**
 * 10 subject color slots + neutral. Colors go on the subject name text, never
 * stripes or dots. 'neutral' = text-2 (PE, Art, extras beyond 10).
 */
export type SubjectColor =
  | 'blue'
  | 'teal'
  | 'green'
  | 'ochre'
  | 'rust'
  | 'wine'
  | 'violet'
  | 'olive'
  | 'pine'
  | 'plum'
  | 'neutral';

/** 'school' = school blue (default). Presets change only the accent; pink stays. */
export type AppLocale = 'en' | 'th';

export interface User {
  id: ID;
  email: string;
  fullName: string;
  username: string; // +
  avatarUrl?: string;
  avatarColor: SubjectColor; // +
  createdAt: ISODate;
}

export interface ClassRoom {
  id: ID;
  name: string;
  code: string; // 6 chars, class code alphabet
  schoolYear?: string; // + e.g. "2026-27"
  ownerId: ID; // the teacher who created it; other teachers are co-teachers
  archived: boolean; // +
  createdAt: ISODate;
}

// + a class is a whole group of students; subjects live inside it
export interface Subject {
  id: ID;
  classId: ID;
  name: string;
  color: SubjectColor;
  teacherName?: string;
  room?: string; // + where it's taught
  sortOrder: number;
}

export interface Membership {
  id: ID;
  classId: ID;
  userId: ID;
  role: Role;
  joinedAt: ISODate;
}

export interface Assignment {
  id: ID;
  classId: ID;
  title: string;
  type: ItemType;
  subjectId: ID | null; // + null only for class-wide ANNOUNCEMENT / EVENT
  description?: string; // safe markdown
  dueDate: ISODate | null;
  allDay: boolean; // +
  workload: Workload | null; // null for ANNOUNCEMENT and EVENT
  endDate?: ISODate; // + EVENT only (dueDate = start)
  pinned?: boolean; // + undated ANNOUNCEMENT kept up past 14 days
  location?: string; // + EVENT only
  createdBy: ID;
  createdAt: ISODate;
  updatedBy?: ID; // +
  updatedAt?: ISODate; // +
}

export interface Completion {
  id: ID;
  assignmentId: ID;
  userId: ID;
  completedAt: ISODate;
}

export interface PersonalOverride {
  id: ID;
  assignmentId: ID;
  userId: ID;
  overrideDueDate: ISODate;
  allDay: boolean; // +
  seenClassDueDate: ISODate | null; // + detects class-date changes
}

export interface PersonalTask {
  id: ID;
  userId: ID;
  title: string;
  notes?: string; // +
  dueDate: ISODate | null;
  allDay: boolean;
  workload: Workload; // + default 1
  isCompleted: boolean;
  completedAt?: ISODate;
  createdAt: ISODate;
}

/**
 * Planner: a stretch of time the user set aside for one class item or personal task. One item
 * can have blocks on several days. Times are minutes from local midnight, in steps of 15.
 */
export interface PlanBlock {
  id: ID;
  userId: ID;
  /** Exactly one of these. */
  assignmentId?: ID;
  taskId?: ID;
  day: string; // yyyy-MM-dd
  start: number;
  minutes: number;
}

export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday

export interface TimetableSlot {
  id: ID;
  classId: ID;
  dayOfWeek: DayOfWeek;
  periodNumber: number;
  subjectId: ID; // replaces subject_name
  roomNumber?: string;
}

export interface TimetableSettings {
  classId: ID;
  includeSaturday: boolean;
  includeSunday: boolean;
  /** Which period is lunch on each day (it differs between days); a day without one has no entry. */
  lunch?: Partial<Record<DayOfWeek, number>>;
  /** Dates (`yyyy-MM-dd`) with 40-minute periods, such as event days. */
  shortDays?: string[];
}

/** A staff member asked to co-teach a class with its code; the class owner approves it. */
export interface CoTeacherRequest {
  id: ID;
  classId: ID;
  userId: ID;
  createdAt: ISODate;
}

// Times are local "HH:mm"
export interface BellPeriod {
  classId: ID;
  periodNumber: number;
  start: string;
  end: string;
}

// The normalized entity tables (the store holds these; domain functions read them)
export interface EntityData {
  users: Record<ID, User>;
  classes: Record<ID, ClassRoom>;
  subjects: Record<ID, Subject>;
  memberships: Record<ID, Membership>;
  assignments: Record<ID, Assignment>;
  completions: Record<ID, Completion>;
  overrides: Record<ID, PersonalOverride>;
  personalTasks: Record<ID, PersonalTask>;
  /** Latest class-channel counts (STATS_UPDATED); used in place of counting completion rows. */
  stats?: Record<ID, number>;
}

// Unified feed row (derived, never stored)
export type FeedItem =
  | {
      kind: 'class';
      assignment: Assignment;
      classRoom: ClassRoom;
      subject: Subject | null;
      effectiveDue: ISODate | null;
      allDay: boolean; // + effective (the override's, if any)
      isOverridden: boolean;
      completedByMe: boolean;
      completionCount: number;
      eligibleCount: number;
    }
  | { kind: 'personal'; task: PersonalTask; effectiveDue: ISODate | null; allDay: boolean };

// Anonymous progress: the only completion shape Student and Manager UI may read
export interface ClassProgress {
  count: number;
  eligible: number;
  percent: number;
}

// Teacher-only: reachable only via selectRoster(), gated by 'completions.viewRoster'
export interface Roster {
  assignmentId: ID;
  done: { userId: ID; name: string; completedAt: ISODate }[];
  notYet: { userId: ID; name: string }[];
}

export interface StudentSummary {
  userId: ID;
  name: string;
  completionRate14d: number | null; // percent 0–100; null when nothing was due in the window
  overdueCount: number;
  dueNext7d: number;
}

export interface DayLoad {
  date: string; // yyyy-MM-dd
  points: number;
  level: 0 | 1 | 2 | 3 | 4 | 5;
  itemIds: ID[];
}

// Realtime: three channel kinds so completion identities never reach students
export type Channel = `class:${ID}` | `class:${ID}:teacher` | `user:${ID}`;

export type RealtimeEvent =
  | { type: 'ASSIGNMENT_CREATED'; classId: ID; assignment: Assignment }
  | { type: 'ASSIGNMENT_UPDATED'; classId: ID; assignment: Assignment }
  | { type: 'ASSIGNMENT_DELETED'; classId: ID; assignmentId: ID }
  | { type: 'STATS_UPDATED'; classId: ID; assignmentId: ID; count: number } // class channel
  // `counted`: the class's count arrives on its own (STATS_UPDATED), so this one doesn't move it.
  | { type: 'TASK_COMPLETED'; classId: ID; completion: Completion; counted?: true } // teacher + own user channel
  | { type: 'TASK_UNCOMPLETED'; classId: ID; assignmentId: ID; userId: ID; counted?: true } // teacher + own user channel
  // `restore`: the undo of a removal puts the member back (with their check-offs, server-side).
  | { type: 'MEMBERSHIP_UPDATED'; classId: ID; membership: Membership; restore?: true } // + the member's user channel
  | { type: 'MEMBERSHIP_REMOVED'; classId: ID; membershipId: ID; userId: ID } // + the member's user channel
  // The class's whole timetable / subject list (a real client may refetch instead of reading it).
  | {
      type: 'TIMETABLE_UPDATED';
      classId: ID;
      slots: TimetableSlot[];
      bells: BellPeriod[];
      settings: TimetableSettings;
    }
  // `reassignTo`: the subject that takes the items of the removed ones.
  | { type: 'SUBJECTS_UPDATED'; classId: ID; subjects: Subject[]; reassignTo?: ID }
  | { type: 'SUBJECT_CREATED'; classId: ID; subject: Subject } // "+ Add subject" in the form
  // + creator's user channel: nobody else is in a new class yet
  | {
      type: 'CLASS_CREATED';
      classId: ID;
      classRoom: ClassRoom;
      subjects: Subject[];
      membership: Membership;
    }
  // Rename or archive (owner). `code` says the code changes: 'new' makes one, 'restore' is its
  // undo, bringing the replaced code back; without it the code never changes.
  | { type: 'CLASS_UPDATED'; classId: ID; classRoom: ClassRoom; code?: 'new' | 'restore' }
  // + teacher channel and the requester's user channel
  | { type: 'COTEACHER_REQUESTED'; classId: ID; request: CoTeacherRequest }
  | { type: 'COTEACHER_REQUEST_RESOLVED'; classId: ID; requestId: ID; userId: ID }
  | { type: 'USER_UPDATED'; user: User } // + profile, the user's own channel
  // + user channel only: private to the owner (multi-device sync)
  | { type: 'PERSONAL_TASK_UPSERTED'; task: PersonalTask }
  | { type: 'PERSONAL_TASK_DELETED'; userId: ID; taskId: ID }
  | { type: 'OVERRIDE_SET'; override: PersonalOverride }
  | { type: 'OVERRIDE_CLEARED'; userId: ID; assignmentId: ID }
  | { type: 'NOTICE_DISMISSED'; userId: ID; assignmentId: ID } // own user channel
  | { type: 'PLAN_SET'; block: PlanBlock }
  | { type: 'PLAN_REMOVED'; userId: ID; blockId: ID };

export interface EventEnvelope {
  id: ID;
  channel: Channel;
  event: RealtimeEvent;
  origin: 'local' | 'remote';
  sentAt: ISODate;
}

// Google Calendar sync (status only; tokens never reach the client)
export interface GoogleCalendarState {
  status: 'disconnected' | 'connecting' | 'active' | 'syncing' | 'needs_reauth' | 'error';
  email?: string;
  lastSyncedAt?: ISODate;
  lastError?: string;
  options: {
    includePersonal: boolean;
    includeEvents: boolean;
    includeAnnouncements: boolean;
    keepCompleted: boolean;
    useGoogleReminders: boolean;
    /** Planned blocks as timed events. Missing = on. */
    includePlans?: boolean;
  };
}

export interface GoogleCalendarService {
  connect(): Promise<void>; // real: window.location = '/api/integrations/google/start'
  disconnect(deleteCalendar: boolean): Promise<void>;
  resync(): Promise<void>;
  updateOptions(o: Partial<GoogleCalendarState['options']>): Promise<void>;
  /** The server's state: null = not connected; undefined = keep the local one (mock). */
  load(): Promise<GoogleCalendarState | null | undefined>;
}
