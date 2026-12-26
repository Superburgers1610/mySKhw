// Zustand store. Server-like changes go out through services/realtime and come back through
// applyEnvelope → applyEvent: the one write path. Actions return the inverse event so a toast's
// Undo can emit it.
import { create } from 'zustand';
import { createJSONStorage, devtools, persist } from 'zustand/middleware';
import { isSchoolEmail, nameFromEmail } from '@/domain/auth';
import { generateClassCode, normalizeCode } from '@/domain/classCode';
import { isTask } from '@/domain/feed';
import { clampBlock } from '@/domain/planner';
import { DEFAULT_THRESHOLDS, type Thresholds } from '@/domain/workload';
import { can, isEligibleRole, type ClassRole } from '@/domain/permissions';
import { nextSubjectColor } from '@/domain/subjects';
import { channelsForMember } from '@/domain/realtime';
import { type ClassTimetable, withBells, withSlot } from '@/domain/schedule';
import {
  DEFAULT_DARK,
  DEFAULT_LIGHT,
  FROM_ACCENT,
  type DarkTheme,
  type LightTheme,
} from '@/lib/themes';
import type {
  AppLocale,
  Assignment,
  BellPeriod,
  ClassRoom,
  DayOfWeek,
  EventEnvelope,
  Membership,
  GoogleCalendarState,
  ID,
  ISODate,
  ItemType,
  PersonalTask,
  PlanBlock,
  RealtimeEvent,
  Subject,
  TimetableSettings,
  User,
  Workload,
} from '@/domain/types';
import { SCHOOL_EMAIL_DOMAINS, STORAGE_KEY } from '@/lib/brand';
import { now, setClockOffset } from '@/lib/clock';
import { newId, randomToken } from '@/lib/id';
import { auth } from '@/services/auth';
import { googleCalendar } from '@/services/calendar';
import * as data from '@/services/data';
import { loadSnapshot, type Snapshot } from '@/services/data';
import { loadPushPrefs } from '@/services/push';
import { USE_SUPABASE } from '@/services/supabase';
import { realtime } from '@/services/realtime';
import { applyEvent } from './applyEvent';
import { roleInClass, selectIsStaff } from './selectors';
import { simulateEvent } from './simulate';
import { useToasts } from './toasts';
import { ADMIN_EMAILS, DEMO_ACCOUNTS, MAIN_CLASS_ID, STAFF_DIRECTORY } from './demo';
import type { SeedData } from './seed';

// Only the mock loads the demo data (seed.ts): the real backend's bundle never carries it.
const createSeed = USE_SUPABASE ? null : (await import('./seed')).createSeed;

export interface Settings {
  theme: 'light' | 'dark' | 'system';
  /** The theme for each mode; `theme` picks the mode. */
  lightTheme: LightTheme;
  darkTheme: DarkTheme;
  compact: boolean;
  calendarToken: string;
  googleCalendar: GoogleCalendarState;
  locale: AppLocale;
  /** null = the locale's default (Buddhist Era in Thai, Gregorian in English). */
  yearFormat: 'buddhist' | 'gregorian' | null;
  /** null = the locale's default (24h in Thai, 12h in English). */
  timeFormat: '12h' | '24h' | null;
  ics: { includePersonal: boolean; includeAnnouncements: boolean; includeEvents: boolean };
  notifications: {
    enabled: boolean;
    perType: Record<Exclude<ItemType, 'ANNOUNCEMENT'>, { on: boolean; offsetsMin: number[] }>;
    dailySummary: { on: boolean; at: string };
    classUpdates: Record<ID, boolean>;
    quiet?: { from: string; to: string };
    /** A push when a planned block starts. Missing (older saves) = on. */
    planStarts?: boolean;
  };
}

export interface PersonalTaskInput {
  id?: ID;
  title: string;
  dueDate: ISODate | null;
  allDay: boolean;
  workload: Workload;
  notes?: string;
}

/** A class item from the create/edit form. `id` = editing that item. */
export interface AssignmentInput {
  id?: ID;
  classId: ID;
  title: string;
  type: ItemType;
  subjectId: ID | null;
  description?: string;
  dueDate: ISODate | null;
  allDay: boolean;
  workload: Workload | null;
  endDate?: ISODate;
  location?: string;
  /** Undated announcements only: keep it up past 14 days. */
  pinned?: boolean;
}

export type SignInResult = 'ok' | 'wrongAccount';

/** What happened when someone entered a class code. */
export type JoinResult =
  { kind: 'joined' | 'requested' | 'already'; classRoom: ClassRoom } | { kind: 'notFound' };

/** The class preview card on /join: public facts only, never students' names. */
export interface ClassPreview {
  classRoom: ClassRoom;
  teacher: string;
  students: number;
  subjects: number;
  dueThisWeek: number;
}

/** Add co-teacher: only staff accounts qualify (the mock checks its staff list). */
export type AddCoTeacherResult = 'added' | 'notStaff' | 'already' | 'notAllowed' | 'notSignedUp';

export interface ProfileInput {
  fullName: string;
  username: string;
  avatarColor: User['avatarColor'];
}

export interface NewClassInput {
  name: string;
  schoolYear?: string;
  subjects: string[];
}

export interface AppState extends SeedData {
  session: {
    userId: ID | null;
    provider: 'google' | 'email' | null;
    staff?: boolean;
    /** School admin, from the database; the mock checks ADMIN_EMAILS. */
    admin?: boolean;
  };
  settings: Settings;
  /**
   * Session-only UI state. askReminders: a student who just joined a class with reminders off is
   * asked once, as a row on the hub with a bell toggle.
   */
  ui: { activeClassId: ID | null; devToolOpen: boolean; askReminders: boolean };
  /** Dev Tool state. Only roleOverride, latencyMs and thresholds are persisted. */
  dev: {
    roleOverride: Record<ID, ClassRole>;
    latencyMs: number;
    online: boolean;
    autoplay: { on: boolean; everySec: number };
    failNext: boolean;
    /** Time travel: added to the real clock (lib/clock). */
    clockOffsetMs: number;
    /** Workload points to level cut-offs, tunable live in the Dev Tool. */
    thresholds: Thresholds;
    log: EventEnvelope[];
  };
  /** Per user: notices they dismissed. Device-local in the prototype. */
  dismissedNotices: Record<ID, ID[]>;
  /** Real backend: whose data, the server's change stamps and when, at the last full load. */
  sync: { userId: ID | null; versions: string; at: number };
  /** Real backend: the user's own changes made offline, sent in order once back online. */
  outbox: RealtimeEvent[];

  updateSettings(patch: Partial<Settings>): void;
  /** The class the teacher views (desktop "Your classes" list, class switcher). UI state only. */
  setActiveClass(classId: ID): void;
  resetDemo(): void;
  applyEnvelope(envelope: EventEnvelope): void;
  /** Check off / un-check a class item. Returns the undo event, or null if not allowed. */
  toggleComplete(assignmentId: ID): RealtimeEvent | null;
  savePersonalTask(input: PersonalTaskInput): RealtimeEvent | null;
  togglePersonalTask(id: ID): RealtimeEvent | null;
  deletePersonalTask(id: ID): RealtimeEvent | null;
  dismissNotice(assignmentId: ID): void;
  /** Planner: a new block for a class item or personal task on `day`. The undo removes it. */
  planItem(
    item: { assignmentId: ID } | { taskId: ID },
    day: string,
    start: number,
    minutes: number,
  ): RealtimeEvent | null;
  /** Move a block (another time or day) or resize it; snapped to 15 minutes, inside the day. */
  updatePlan(
    id: ID,
    patch: Partial<Pick<PlanBlock, 'day' | 'start' | 'minutes'>>,
  ): RealtimeEvent | null;
  removePlan(id: ID): RealtimeEvent | null;
  /** Post or edit a class item; null if the user may not. */
  saveAssignment(input: AssignmentInput): RealtimeEvent | null;
  /** Delete a class item; the undo re-creates it. */
  deleteAssignment(id: ID): RealtimeEvent | null;
  /** Set (or with `due` null, remove) the user's own due date for a class item. */
  setOverride(
    assignmentId: ID,
    due: { due: ISODate; allDay: boolean } | null,
  ): RealtimeEvent | null;
  /** "+ Add subject": a new subject in the class, or the existing one with that name. */
  addSubject(classId: ID, name: string): Subject | null;
  /** Role Simulator (dev only): act as another role in a class; null = the real role. */
  setRoleOverride(classId: ID, role: ClassRole | null): void;
  /** Dev Tool knobs; latency, connection, failure and time travel also reach the services. */
  updateDev(patch: Partial<Omit<AppState['dev'], 'log' | 'roleOverride'>>): void;
  setDevToolOpen(open: boolean): void;
  /** The hub's reminders row answered or dismissed (see ui.askReminders). */
  dismissRemindersAsk(): void;
  /** Dev Tool session toggle: signed out, or signed in again as the demo student. */
  setSignedIn(signedIn: boolean): void;
  /**
   * Google sign-in (mock): school accounts only. An unknown school address gets a new account;
   * the user's first class becomes the active one.
   */
  signIn(account: { email: string; name: string }): SignInResult;
  signOut(): void;
  /** Real backend: replace the data with what the server holds for this user (null = signed out). */
  adoptSnapshot(snapshot: Snapshot | null): void;
  /** The class behind a code, for the /join preview card; null if none. */
  previewClass(code: string): ClassPreview | null;
  /** Join with a code: students join at once; staff send a co-teacher request. */
  joinClass(code: string): JoinResult;
  /** Teacher first run: a new class with a unique code, the user as its owner. */
  createClass(input: NewClassInput): ClassRoom | null;
  /** Timetable edit: one cell's subject and room, `'lunch'` (that day's lunch), or `null` (free). */
  saveSlot(
    classId: ID,
    dayOfWeek: DayOfWeek,
    periodNumber: number,
    slot: { subjectId: ID; roomNumber?: string } | 'lunch' | null,
  ): RealtimeEvent | null;
  /** Make / remove a Student Manager (co-teachers and owner; no limit). */
  setManager(membershipId: ID, manager: boolean): RealtimeEvent | null;
  /** Remove a student or manager (co-teachers, owner) or a co-teacher (owner only). Never the owner. */
  removeMember(membershipId: ID): RealtimeEvent | null;
  /** Owner adds a staff member as co-teacher by school email. */
  addCoTeacher(classId: ID, email: string): AddCoTeacherResult;
  /** Owner approves or declines a co-teacher request. */
  resolveCoTeacherRequest(requestId: ID, approve: boolean): boolean;
  /** Leave a class (students, managers, co-teachers; the owner archives instead). */
  leaveClass(classId: ID): boolean;
  /** Owner: archive (read-only, hidden from everyone's lists) or make a new code. */
  archiveClass(classId: ID): RealtimeEvent | null;
  regenerateCode(classId: ID): RealtimeEvent | null;
  /**
   * Subject list edits: add, rename, recolor, reorder, remove. Items of a removed subject
   * move to `reassignTo` first (their subject is required).
   */
  saveSubjects(classId: ID, subjects: Subject[], reassignTo?: ID): RealtimeEvent | null;
  /** Profile: name 2–40, a unique username (3–20: a–z, 0–9, _), avatar color. */
  saveProfile(input: ProfileInput): 'saved' | 'taken' | 'invalid';
  /**
   * Delete account (mock): leaves every class and deletes personal tasks, then signs out.
   * Refused while the user owns classes (they archive them first).
   */
  deleteAccount(): boolean;
  /** Download my data (mock): the user's own records as JSON, never other people's. */
  exportMyData(): string;
  /** Google Calendar live sync (mock): connect, resync, disconnect, options. */
  connectGoogle(): Promise<void>;
  resyncGoogle(): Promise<void>;
  disconnectGoogle(deleteCalendar: boolean): Promise<void>;
  setGoogleOptions(patch: Partial<GoogleCalendarState['options']>): void;
  /** Dev Tool: the user revoked access in Google, or the last sync failed. */
  simulateGoogle(problem: 'revoked' | 'error'): void;
  /** Subscribe link: a new token; old subscriptions stop updating. */
  resetCalendarToken(): void;
  /** Bell schedule and weekend days; slots of removed periods go too. */
  saveBells(
    classId: ID,
    bells: BellPeriod[],
    weekend: Pick<TimetableSettings, 'includeSaturday' | 'includeSunday'>,
  ): RealtimeEvent | null;
  /** The dates with short periods, replacing the class's list. */
  saveShortDays(classId: ID, shortDays: string[]): RealtimeEvent | null;
  /** Dev Tool event simulator: server-side changes by other people, as remote events. */
  simulate(kind: SimulatedEvent): Assignment | null;
}

export type SimulatedEvent = 'peerCheck' | 'peerUncheck' | 'newItem' | 'dueChange' | 'delete';

const HOUR = 60;
const DAY = 24 * HOUR;

const defaultSettings = (): Settings => ({
  theme: 'system',
  lightTheme: DEFAULT_LIGHT,
  darkTheme: DEFAULT_DARK,
  compact: false,
  calendarToken: randomToken(),
  googleCalendar: {
    status: 'disconnected',
    options: {
      includePersonal: true,
      includeEvents: true,
      includeAnnouncements: false,
      keepCompleted: false,
      useGoogleReminders: false,
    },
  },
  locale: 'en',
  yearFormat: null,
  timeFormat: null,
  ics: { includePersonal: true, includeAnnouncements: true, includeEvents: true },
  notifications: {
    enabled: false,
    perType: {
      HOMEWORK: { on: true, offsetsMin: [3 * HOUR] },
      TEST: { on: true, offsetsMin: [2 * DAY, DAY] },
      QUIZ: { on: true, offsetsMin: [DAY] },
      PROJECT: { on: true, offsetsMin: [7 * DAY, 2 * DAY] },
      EVENT: { on: true, offsetsMin: [DAY, HOUR] },
    },
    dailySummary: { on: false, at: '07:00' },
    classUpdates: {},
    quiet: { from: '22:00', to: '07:00' },
  },
});

// Signed out until someone signs in: /login, or /join with a class code. The real backend starts
// with no rows (the server fills them in), so the demo data stays out of its bundle.
const demoState = () => ({
  ...(createSeed ? createSeed(now()) : EMPTY_DATA),
  ui: {
    activeClassId: USE_SUPABASE ? null : MAIN_CLASS_ID,
    devToolOpen: false,
    askReminders: false,
  },
  dismissedNotices: {},
  stats: {},
  sync: { userId: null, versions: '', at: 0 },
  outbox: [],
});
const SIGNED_OUT: AppState['session'] = { userId: null, provider: null };
/** No rows: the real backend signed out, before the server answers. */
const EMPTY_DATA: SeedData = {
  users: {},
  classes: {},
  subjects: {},
  memberships: {},
  assignments: {},
  completions: {},
  overrides: {},
  personalTasks: {},
  stats: {},
  timetable: {},
  timetableSettings: {},
  bellSchedule: [],
  coTeacherRequests: {},
  planBlocks: {},
};

/** The user's first class, so the Role Simulator and the teacher overview have one in view. */
const firstClassOf = (s: Pick<AppState, 'memberships' | 'classes'>, userId: ID): ID | null =>
  Object.values(s.memberships).find((m) => m.userId === userId && !s.classes[m.classId]?.archived)
    ?.classId ?? null;

const roleIn = roleInClass;

/**
 * Sends one of the user's own changes. With an `undo` it is applied at once (the echo is idempotent)
 * and rolled back if the service rejects it; without one it is applied when the echo arrives.
 * Returns the undo for the caller's toast.
 */
function send(event: RealtimeEvent, undo?: RealtimeEvent): RealtimeEvent {
  const apply = (e: RealtimeEvent) => useAppStore.setState((s) => applyEvent(s, e));
  if (undo) apply(event);
  // Changes are already waiting (the device was offline): this one queues behind them, or it
  // would reach the server first (an un-check before its own check-off).
  if (USE_SUPABASE && KEEPS_OFFLINE.has(event.type) && useAppStore.getState().outbox.length) {
    if (!undo) apply(event);
    useAppStore.setState((s) => ({ outbox: [...s.outbox, event] }));
    void flushOutbox().then(flushOutbox); // twice: a flush that was just ending missed this one
    return undo ?? event;
  }
  realtime.emit(event).catch((e) => {
    // Offline with the real backend: the user's own check-offs, tasks and due dates wait on this
    // device and go out when it's back (the Offline banner says so). Posting still needs a network.
    if (USE_SUPABASE && KEEPS_OFFLINE.has(event.type) && isNetworkError(e)) {
      if (!undo) apply(event);
      useAppStore.setState((s) => ({ outbox: [...s.outbox, event] }));
      return;
    }
    if (undo) apply(undo);
    useToasts.getState().fail(() => send(event, undo));
  });
  return undo ?? event;
}

const KEEPS_OFFLINE = new Set<RealtimeEvent['type']>([
  'TASK_COMPLETED',
  'TASK_UNCOMPLETED',
  'PERSONAL_TASK_UPSERTED',
  'PERSONAL_TASK_DELETED',
  'OVERRIDE_SET',
  'OVERRIDE_CLEARED',
  'NOTICE_DISMISSED',
  'PLAN_SET',
  'PLAN_REMOVED',
]);

/** The request never reached the server (Chrome, Safari and Firefox word it differently). */
const isNetworkError = (e: unknown) =>
  (typeof navigator !== 'undefined' && !navigator.onLine) ||
  /failed to fetch|load failed|networkerror|network request failed/i.test(String(e));

/** Counts sign-outs, so a load that was in flight can tell it must not bring the user back. */
let signOuts = 0;

let flushing: Promise<boolean> | null = null;
/**
 * Sends the outbox in order. True when it's empty. A change the server refuses is dropped: the
 * next full load shows what the server has.
 */
function flushOutbox(): Promise<boolean> {
  return (flushing ??= (async () => {
    try {
      // The queue belongs to whoever this device's data belongs to. If someone else has signed in
      // since (the last session ended without Sign out), sending it would write it under their name.
      const owner = useAppStore.getState().session.userId;
      const signedIn = await data.sessionUserId();
      if (owner && signedIn && signedIn !== owner) useAppStore.setState({ outbox: [] });
      for (;;) {
        const [event] = useAppStore.getState().outbox;
        if (!event) return true;
        try {
          await realtime.emit(event);
        } catch (e) {
          if (isNetworkError(e)) return false;
        }
        useAppStore.setState((s) => ({ outbox: s.outbox.slice(1) }));
      }
    } finally {
      flushing = null;
    }
  })());
}

/** One class's timetable, bells and weekend settings. */
function timetableOf(s: AppState, classId: ID): ClassTimetable {
  return {
    slots: Object.values(s.timetable).filter((x) => x.classId === classId),
    bells: s.bellSchedule.filter((b) => b.classId === classId),
    settings: s.timetableSettings[classId] ?? {
      classId,
      includeSaturday: false,
      includeSunday: false,
    },
  };
}

/** Sends a whole-timetable change (managers and teachers only), with the old one as undo. */
function sendTimetable(
  s: AppState,
  classId: ID,
  next: ClassTimetable,
  previous = timetableOf(s, classId),
): RealtimeEvent | null {
  if (!can(roleInClass(s, classId), 'timetable.edit')) return null;
  return send(
    { type: 'TIMETABLE_UPDATED', classId, ...next },
    { type: 'TIMETABLE_UPDATED', classId, ...previous },
  );
}

/** Undo events are sent like any other change. */
export const emitUndo = (event: RealtimeEvent): void => void send(event, undefined);

export const useAppStore = create<AppState>()(
  devtools(
    persist(
      (set, get) => ({
        ...demoState(),
        session: SIGNED_OUT,
        settings: defaultSettings(),
        dev: {
          roleOverride: {},
          latencyMs: 0,
          online: true,
          autoplay: { on: false, everySec: 5 },
          failNext: false,
          clockOffsetMs: 0,
          thresholds: DEFAULT_THRESHOLDS,
          log: [],
        },

        updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
        setActiveClass: (classId) => set((s) => ({ ui: { ...s.ui, activeClassId: classId } })),

        // Keeps settings (theme, language…): "Reset demo data" resets data, not preferences. The
        // session stays if that account is part of the demo data.
        resetDemo: () =>
          set((s) => {
            const fresh = demoState();
            const userId =
              s.session.userId && fresh.users[s.session.userId] ? s.session.userId : null;
            return {
              ...fresh,
              session: userId ? s.session : SIGNED_OUT,
              ui: {
                ...s.ui,
                activeClassId: (userId && firstClassOf(fresh, userId)) ?? MAIN_CLASS_ID,
              },
              dev: { ...s.dev, roleOverride: {}, log: [] },
            };
          }),

        applyEnvelope: (envelope) =>
          set((s) => ({
            ...applyEvent(s, envelope.event),
            dev: { ...s.dev, log: [envelope, ...s.dev.log].slice(0, 50) },
          })),

        toggleComplete: (assignmentId) => {
          const s = get();
          const userId = s.session.userId;
          const a = s.assignments[assignmentId];
          if (!userId || !a || !isTask(a)) return null;
          if (!can(roleIn(s, a.classId), 'item.complete')) return null; // teachers never check off
          const classId = a.classId;
          const mine = Object.values(s.completions).find(
            (c) => c.assignmentId === a.id && c.userId === userId,
          );
          if (mine) {
            // Undo restores the completion as it was, with its timestamp.
            return send(
              { type: 'TASK_UNCOMPLETED', classId, assignmentId: a.id, userId },
              { type: 'TASK_COMPLETED', classId, completion: mine },
            );
          }
          const completion = {
            id: newId(),
            assignmentId: a.id,
            userId,
            completedAt: now().toISOString(),
          };
          return send(
            { type: 'TASK_COMPLETED', classId, completion },
            { type: 'TASK_UNCOMPLETED', classId, assignmentId: a.id, userId },
          );
        },

        savePersonalTask: ({ notes, ...fields }) => {
          const userId = get().session.userId;
          if (!userId) return null;
          const previous = fields.id ? get().personalTasks[fields.id] : undefined;
          const task: PersonalTask = {
            isCompleted: false,
            createdAt: now().toISOString(),
            ...previous,
            ...fields,
            notes: notes?.trim() || undefined,
            id: previous?.id ?? newId(),
            userId,
          };
          return send(
            { type: 'PERSONAL_TASK_UPSERTED', task },
            previous
              ? { type: 'PERSONAL_TASK_UPSERTED', task: previous }
              : { type: 'PERSONAL_TASK_DELETED', userId, taskId: task.id },
          );
        },

        togglePersonalTask: (id) => {
          const task = get().personalTasks[id];
          if (!task) return null;
          const done = !task.isCompleted;
          return send(
            {
              type: 'PERSONAL_TASK_UPSERTED',
              task: {
                ...task,
                isCompleted: done,
                completedAt: done ? now().toISOString() : undefined,
              },
            },
            { type: 'PERSONAL_TASK_UPSERTED', task },
          );
        },

        deletePersonalTask: (id) => {
          const task = get().personalTasks[id];
          if (!task) return null;
          return send(
            { type: 'PERSONAL_TASK_DELETED', userId: task.userId, taskId: id },
            { type: 'PERSONAL_TASK_UPSERTED', task },
          );
        },

        planItem: (item, day, start, minutes) => {
          const userId = get().session.userId;
          if (!userId) return null;
          const block: PlanBlock = {
            id: newId(),
            userId,
            ...item,
            day,
            ...clampBlock(start, minutes),
          };
          return send(
            { type: 'PLAN_SET', block },
            { type: 'PLAN_REMOVED', userId, blockId: block.id },
          );
        },

        updatePlan: (id, patch) => {
          const block = get().planBlocks[id];
          if (!block) return null;
          const next = { ...block, ...patch };
          return send(
            { type: 'PLAN_SET', block: { ...next, ...clampBlock(next.start, next.minutes) } },
            { type: 'PLAN_SET', block },
          );
        },

        removePlan: (id) => {
          const block = get().planBlocks[id];
          if (!block) return null;
          return send(
            { type: 'PLAN_REMOVED', userId: block.userId, blockId: id },
            { type: 'PLAN_SET', block },
          );
        },

        saveAssignment: ({ id, description, location, ...fields }) => {
          const s = get();
          const userId = s.session.userId;
          const previous = id ? s.assignments[id] : undefined;
          const classId = previous?.classId ?? fields.classId;
          if (!userId || !can(roleIn(s, classId), previous ? 'item.edit' : 'item.create'))
            return null;
          const stamp = now().toISOString();
          const assignment: Assignment = {
            ...previous,
            ...fields,
            classId,
            title: fields.title.trim(),
            description: description?.trim() || undefined,
            location: location?.trim() || undefined,
            id: previous?.id ?? newId(),
            createdBy: previous?.createdBy ?? userId,
            createdAt: previous?.createdAt ?? stamp,
            ...(previous ? { updatedBy: userId, updatedAt: stamp } : {}),
          };
          return send(
            { type: previous ? 'ASSIGNMENT_UPDATED' : 'ASSIGNMENT_CREATED', classId, assignment },
            previous
              ? { type: 'ASSIGNMENT_UPDATED', classId, assignment: previous }
              : { type: 'ASSIGNMENT_DELETED', classId, assignmentId: assignment.id },
          );
        },

        deleteAssignment: (id) => {
          const s = get();
          const a = s.assignments[id];
          if (!a || !can(roleIn(s, a.classId), 'item.delete')) return null;
          return send(
            { type: 'ASSIGNMENT_DELETED', classId: a.classId, assignmentId: id },
            { type: 'ASSIGNMENT_CREATED', classId: a.classId, assignment: a },
          );
        },

        setOverride: (assignmentId, due) => {
          const s = get();
          const userId = s.session.userId;
          const a = s.assignments[assignmentId];
          if (!userId || !a || !isTask(a) || !can(roleIn(s, a.classId), 'item.override'))
            return null;
          const previous = Object.values(s.overrides).find(
            (o) => o.assignmentId === assignmentId && o.userId === userId,
          );
          if (!due && !previous) return null;
          const undo: RealtimeEvent = previous
            ? { type: 'OVERRIDE_SET', override: previous }
            : { type: 'OVERRIDE_CLEARED', userId, assignmentId };
          return send(
            due
              ? {
                  type: 'OVERRIDE_SET',
                  override: {
                    id: previous?.id ?? newId(),
                    assignmentId,
                    userId,
                    overrideDueDate: due.due,
                    allDay: due.allDay,
                    // The class due date when the user set theirs, to show when the class date changes.
                    seenClassDueDate: a.dueDate,
                  },
                }
              : { type: 'OVERRIDE_CLEARED', userId, assignmentId },
            undo,
          );
        },

        addSubject: (classId, rawName) => {
          const s = get();
          const name = rawName.trim();
          if (!name || !can(roleIn(s, classId), 'subjects.manage')) return null;
          const inClass = Object.values(s.subjects).filter((x) => x.classId === classId);
          const same = inClass.find((x) => x.name.toLowerCase() === name.toLowerCase());
          if (same) return same;
          const subject: Subject = {
            id: newId(),
            classId,
            name,
            color: nextSubjectColor(name, new Set(inClass.map((x) => x.color))),
            sortOrder: Math.max(0, ...inClass.map((x) => x.sortOrder)) + 1,
          };
          send({ type: 'SUBJECT_CREATED', classId, subject });
          return subject;
        },

        saveSlot: (classId, dayOfWeek, periodNumber, slot) => {
          const s = get();
          const next = withSlot(timetableOf(s, classId), dayOfWeek, periodNumber, slot, newId());
          return sendTimetable(s, classId, next);
        },

        saveBells: (classId, bells, weekend) => {
          const s = get();
          return sendTimetable(s, classId, withBells(timetableOf(s, classId), bells, weekend));
        },

        saveShortDays: (classId, shortDays) => {
          const s = get();
          const tt = timetableOf(s, classId);
          const on = (days: string[]) => ({ ...tt, settings: { ...tt.settings, shortDays: days } });
          // The undo always lists the dates: a save without them leaves the server's as they are.
          return sendTimetable(s, classId, on(shortDays), on(tt.settings.shortDays ?? []));
        },

        setManager: (membershipId, manager) => {
          const s = get();
          const m = s.memberships[membershipId];
          if (!m || m.role === 'TEACHER' || !can(roleIn(s, m.classId), 'members.promote'))
            return null;
          const role = manager ? 'STUDENT_MANAGER' : 'STUDENT';
          if (m.role === role) return null;
          return send(
            { type: 'MEMBERSHIP_UPDATED', classId: m.classId, membership: { ...m, role } },
            { type: 'MEMBERSHIP_UPDATED', classId: m.classId, membership: m },
          );
        },

        removeMember: (membershipId) => {
          const s = get();
          const m = s.memberships[membershipId];
          if (!m || s.classes[m.classId]?.ownerId === m.userId) return null;
          const role = roleIn(s, m.classId);
          const allowed =
            m.role === 'TEACHER' ? can(role, 'coTeachers.manage') : can(role, 'members.promote');
          if (!allowed) return null;
          return send(
            { type: 'MEMBERSHIP_REMOVED', classId: m.classId, membershipId, userId: m.userId },
            { type: 'MEMBERSHIP_UPDATED', classId: m.classId, membership: m, restore: true },
          );
        },

        addCoTeacher: (classId, email) => {
          const s = get();
          if (!can(roleIn(s, classId), 'coTeachers.manage')) return 'notAllowed';
          const address = email.trim().toLowerCase();
          const staff = STAFF_DIRECTORY.find((x) => x.email === address);
          if (!staff) return 'notStaff';
          const user: User = Object.values(s.users).find((u) => u.email === address) ?? {
            id: newId(),
            email: address,
            fullName: staff.name,
            username: address.split('@')[0]!.replace(/[^a-z0-9_]/g, '_'),
            avatarColor: 'plum',
            createdAt: now().toISOString(),
          };
          const existing = Object.values(s.memberships).find(
            (m) => m.classId === classId && m.userId === user.id,
          );
          if (existing?.role === 'TEACHER') return 'already';
          if (!s.users[user.id]) set((st) => ({ users: { ...st.users, [user.id]: user } }));
          const membership: Membership = {
            id: existing?.id ?? newId(),
            classId,
            userId: user.id,
            role: 'TEACHER',
            joinedAt: existing?.joinedAt ?? now().toISOString(),
          };
          send(
            { type: 'MEMBERSHIP_UPDATED', classId, membership },
            existing
              ? { type: 'MEMBERSHIP_UPDATED', classId, membership: existing }
              : {
                  type: 'MEMBERSHIP_REMOVED',
                  classId,
                  membershipId: membership.id,
                  userId: user.id,
                },
          );
          return 'added';
        },

        resolveCoTeacherRequest: (requestId, approve) => {
          const s = get();
          const r = s.coTeacherRequests[requestId];
          if (!r || !can(roleIn(s, r.classId), 'coTeachers.manage')) return false;
          send(
            { type: 'COTEACHER_REQUEST_RESOLVED', classId: r.classId, requestId, userId: r.userId },
            { type: 'COTEACHER_REQUESTED', classId: r.classId, request: r },
          );
          if (approve) {
            const membership: Membership = {
              id: newId(),
              classId: r.classId,
              userId: r.userId,
              role: 'TEACHER',
              joinedAt: now().toISOString(),
            };
            send(
              { type: 'MEMBERSHIP_UPDATED', classId: r.classId, membership },
              {
                type: 'MEMBERSHIP_REMOVED',
                classId: r.classId,
                membershipId: membership.id,
                userId: r.userId,
              },
            );
          }
          return true;
        },

        leaveClass: (classId) => {
          const s = get();
          const userId = s.session.userId;
          const m = Object.values(s.memberships).find(
            (x) => x.classId === classId && x.userId === userId,
          );
          if (!m || !can(roleIn(s, classId), 'class.leave')) return false;
          send(
            { type: 'MEMBERSHIP_REMOVED', classId, membershipId: m.id, userId: m.userId },
            { type: 'MEMBERSHIP_UPDATED', classId, membership: m },
          );
          const { [classId]: _left, ...roleOverride } = s.dev.roleOverride;
          set((st) => ({
            ui: { ...st.ui, activeClassId: firstClassOf(get(), m.userId) },
            dev: { ...st.dev, roleOverride },
          }));
          return true;
        },

        archiveClass: (classId) => {
          const s = get();
          const c = s.classes[classId];
          if (!c || !can(roleIn(s, classId), 'class.archive')) return null;
          const undo = send(
            { type: 'CLASS_UPDATED', classId, classRoom: { ...c, archived: true } },
            { type: 'CLASS_UPDATED', classId, classRoom: c },
          );
          const userId = s.session.userId;
          set((st) => ({
            ui: { ...st.ui, activeClassId: userId ? firstClassOf(get(), userId) : null },
          }));
          return undo;
        },

        regenerateCode: (classId) => {
          const s = get();
          const c = s.classes[classId];
          if (!c || !can(roleIn(s, classId), 'class.regenerateCode')) return null;
          const code = generateClassCode(
            new Set(Object.values(s.classes).map((x) => x.code)),
            Math.random,
          );
          return send(
            { type: 'CLASS_UPDATED', classId, classRoom: { ...c, code }, code: 'new' },
            { type: 'CLASS_UPDATED', classId, classRoom: c, code: 'restore' },
          );
        },

        saveSubjects: (classId, subjects, reassignTo) => {
          const s = get();
          if (!can(roleIn(s, classId), 'subjects.manage')) return null;
          const previous = Object.values(s.subjects).filter((x) => x.classId === classId);
          const kept = new Set(subjects.map((x) => x.id));
          const moved = Object.values(s.assignments).filter(
            (a) => a.classId === classId && a.subjectId && !kept.has(a.subjectId),
          );
          if (moved.length && !reassignTo) return null;
          for (const a of moved)
            send(
              { type: 'ASSIGNMENT_UPDATED', classId, assignment: { ...a, subjectId: reassignTo! } },
              { type: 'ASSIGNMENT_UPDATED', classId, assignment: a },
            );
          return send(
            {
              type: 'SUBJECTS_UPDATED',
              classId,
              subjects: subjects.map((x, i) => ({ ...x, classId, sortOrder: i })),
              ...(reassignTo ? { reassignTo } : {}),
            },
            { type: 'SUBJECTS_UPDATED', classId, subjects: previous },
          );
        },

        saveProfile: ({ fullName, username, avatarColor }) => {
          const s = get();
          const me = s.session.userId ? s.users[s.session.userId] : undefined;
          const name = fullName.trim();
          const handle = username.trim().toLowerCase();
          if (!me || name.length < 2 || name.length > 40 || !/^[a-z0-9_]{3,20}$/.test(handle))
            return 'invalid';
          if (Object.values(s.users).some((u) => u.id !== me.id && u.username === handle))
            return 'taken';
          send(
            {
              type: 'USER_UPDATED',
              user: { ...me, fullName: name, username: handle, avatarColor },
            },
            { type: 'USER_UPDATED', user: me },
          );
          return 'saved';
        },

        deleteAccount: () => {
          const s = get();
          const userId = s.session.userId;
          if (!userId) return false;
          const mine = Object.values(s.memberships).filter((m) => m.userId === userId);
          if (
            mine.some(
              (m) => s.classes[m.classId]?.ownerId === userId && !s.classes[m.classId]?.archived,
            )
          )
            return false;
          for (const m of mine)
            send({ type: 'MEMBERSHIP_REMOVED', classId: m.classId, membershipId: m.id, userId });
          for (const t of Object.values(s.personalTasks).filter((x) => x.userId === userId))
            send({ type: 'PERSONAL_TASK_DELETED', userId, taskId: t.id });
          // The mock drops the account locally; the real backend calls /api/account/delete.
          set((st) => {
            const { [userId]: _gone, ...users } = st.users;
            return { users, session: SIGNED_OUT, dev: { ...st.dev, roleOverride: {} } };
          });
          return true;
        },

        exportMyData: () => {
          const s = get();
          const userId = s.session.userId;
          const mine = <T extends { userId: ID }>(rows: Record<ID, T>) =>
            Object.values(rows).filter((r) => r.userId === userId);
          return JSON.stringify(
            {
              exportedAt: now().toISOString(),
              user: userId ? s.users[userId] : null,
              classes: mine(s.memberships).map((m) => ({
                class: s.classes[m.classId]?.name,
                role: m.role,
                joinedAt: m.joinedAt,
              })),
              personalTasks: mine(s.personalTasks),
              personalDueDates: mine(s.overrides),
              plans: mine(s.planBlocks),
              completions: mine(s.completions),
              settings: { ...s.settings, calendarToken: undefined },
            },
            null,
            2,
          );
        },

        connectGoogle: async () => {
          const gc = () => get().settings.googleCalendar;
          set((s) => ({
            settings: { ...s.settings, googleCalendar: { ...gc(), status: 'connecting' } },
          }));
          await googleCalendar.connect();
          const email = get().users[get().session.userId ?? '']?.email;
          set((s) => ({
            settings: {
              ...s.settings,
              googleCalendar: {
                ...gc(),
                status: 'active',
                email,
                lastSyncedAt: now().toISOString(),
                lastError: undefined,
              },
            },
          }));
        },

        resyncGoogle: async () => {
          const gc = () => get().settings.googleCalendar;
          set((s) => ({
            settings: { ...s.settings, googleCalendar: { ...gc(), status: 'syncing' } },
          }));
          try {
            await googleCalendar.resync();
          } catch {
            // The server records the error; loadGoogle shows it.
          }
          set((s) => ({
            settings: {
              ...s.settings,
              googleCalendar: {
                ...gc(),
                status: 'active',
                lastSyncedAt: now().toISOString(),
                lastError: undefined,
              },
            },
          }));
          await loadGoogle();
        },

        disconnectGoogle: async (deleteCalendar) => {
          await googleCalendar.disconnect(deleteCalendar);
          set((s) => ({
            settings: {
              ...s.settings,
              googleCalendar: {
                status: 'disconnected',
                options: s.settings.googleCalendar.options,
              },
            },
          }));
        },

        setGoogleOptions: (patch) => {
          set((s) => ({
            settings: {
              ...s.settings,
              googleCalendar: {
                ...s.settings.googleCalendar,
                options: { ...s.settings.googleCalendar.options, ...patch },
              },
            },
          }));
          googleCalendar
            .updateOptions(patch)
            .catch(() => useToasts.getState().fail(() => get().setGoogleOptions(patch)));
        },

        simulateGoogle: (problem) =>
          set((s) => ({
            settings: {
              ...s.settings,
              googleCalendar: {
                ...s.settings.googleCalendar,
                status: problem === 'revoked' ? 'needs_reauth' : 'error',
                lastError: problem,
              },
            },
          })),

        resetCalendarToken: () =>
          set((s) => ({ settings: { ...s.settings, calendarToken: randomToken() } })),

        setRoleOverride: (classId, role) =>
          set((s) => {
            const { [classId]: _old, ...rest } = s.dev.roleOverride;
            return { dev: { ...s.dev, roleOverride: role ? { ...rest, [classId]: role } : rest } };
          }),

        updateDev: (patch) => {
          const { latencyMs, online, failNext, clockOffsetMs } = patch;
          realtime.configure(
            Object.fromEntries(
              Object.entries({ latencyMs, online, failNext }).filter(([, v]) => v !== undefined),
            ),
          );
          if (clockOffsetMs !== undefined) setClockOffset(clockOffsetMs);
          set((s) => ({ dev: { ...s.dev, ...patch } }));
        },
        setDevToolOpen: (open) => set((s) => ({ ui: { ...s.ui, devToolOpen: open } })),
        dismissRemindersAsk: () => set((s) => ({ ui: { ...s.ui, askReminders: false } })),
        setSignedIn: (signedIn) => {
          if (signedIn) get().signIn(DEMO_ACCOUNTS[0]!);
          else get().signOut();
        },

        signIn: ({ email, name }) => {
          const address = email.trim().toLowerCase();
          // Admins may sign in from outside the school's domain (the support Gmail).
          if (
            !SCHOOL_EMAIL_DOMAINS.some((d) => isSchoolEmail(email, d)) &&
            !ADMIN_EMAILS.includes(address)
          )
            return 'wrongAccount';
          const s = get();
          // The mock "server" creates the account here; the real backend does it in the OAuth callback.
          const user: User = Object.values(s.users).find((u) => u.email === address) ?? {
            id: newId(),
            email: address,
            fullName: name.trim() || nameFromEmail(address),
            username: address
              .split('@')[0]!
              .replace(/[^a-z0-9_]/g, '_')
              .slice(0, 20),
            avatarColor: 'blue',
            createdAt: now().toISOString(),
          };
          set((st) => ({
            users: { ...st.users, [user.id]: user },
            session: { userId: user.id, provider: 'google' },
            ui: { ...st.ui, activeClassId: firstClassOf(st, user.id) ?? st.ui.activeClassId },
          }));
          return 'ok';
        },

        adoptSnapshot: (snap) =>
          set((s) => {
            if (!snap) return { ...EMPTY_DATA, session: SIGNED_OUT };
            const { userId, isStaff, isAdmin, ...data } = snap;
            return {
              ...data,
              session: { userId, provider: 'google', staff: isStaff, admin: isAdmin },
              ui: {
                ...s.ui,
                activeClassId:
                  s.ui.activeClassId && data.classes[s.ui.activeClassId]
                    ? s.ui.activeClassId
                    : firstClassOf(data, userId),
              },
            };
          }),

        signOut: () => {
          signOuts++;
          void auth.signOut();
          set((s) => ({
            session: SIGNED_OUT,
            ui: { ...s.ui, devToolOpen: false },
            dev: { ...s.dev, roleOverride: {} },
            // Real backend: nothing of theirs stays on the device (shared phones and computers).
            // The demo keeps its shared world so the Dev Tool can switch accounts.
            ...(USE_SUPABASE && {
              ...EMPTY_DATA,
              outbox: [],
              sync: { userId: null, versions: '', at: 0 },
              settings: {
                ...s.settings,
                calendarToken: '',
                notifications: defaultSettings().notifications,
                googleCalendar: defaultSettings().googleCalendar,
              },
            }),
          }));
        },

        previewClass: (raw) => {
          const s = get();
          const code = normalizeCode(raw);
          const classRoom = Object.values(s.classes).find((c) => c.code === code && !c.archived);
          if (!classRoom) return null;
          const members = Object.values(s.memberships).filter((m) => m.classId === classRoom.id);
          const t = now().getTime();
          const due = (a: Assignment) => (a.dueDate ? new Date(a.dueDate).getTime() : -1);
          return {
            classRoom,
            teacher: s.users[classRoom.ownerId]?.fullName ?? '',
            students: members.filter((m) => isEligibleRole(m.role)).length,
            subjects: Object.values(s.subjects).filter((x) => x.classId === classRoom.id).length,
            dueThisWeek: Object.values(s.assignments).filter(
              (a) =>
                a.classId === classRoom.id &&
                isTask(a) &&
                due(a) >= t &&
                due(a) <= t + 7 * 86_400_000,
            ).length,
          };
        },

        joinClass: (raw) => {
          const s = get();
          const userId = s.session.userId;
          const preview = s.previewClass(raw);
          if (!userId || !preview) return { kind: 'notFound' };
          const { classRoom } = preview;
          const classId = classRoom.id;
          if (
            Object.values(s.memberships).some((m) => m.classId === classId && m.userId === userId)
          )
            return { kind: 'already', classRoom };
          const stamp = now().toISOString();
          if (selectIsStaff(s)) {
            // Staff entering a code ask to co-teach; the owner approves on the Class page.
            const pending = Object.values(s.coTeacherRequests).some(
              (r) => r.classId === classId && r.userId === userId,
            );
            if (!pending) {
              const request = { id: newId(), classId, userId, createdAt: stamp };
              send(
                { type: 'COTEACHER_REQUESTED', classId, request },
                { type: 'COTEACHER_REQUEST_RESOLVED', classId, requestId: request.id, userId },
              );
            }
            return { kind: 'requested', classRoom };
          }
          const membership: Membership = {
            id: newId(),
            classId,
            userId,
            role: 'STUDENT',
            joinedAt: stamp,
          };
          send(
            { type: 'MEMBERSHIP_UPDATED', classId, membership },
            { type: 'MEMBERSHIP_REMOVED', classId, membershipId: membership.id, userId },
          );
          set((st) => ({
            ui: {
              ...st.ui,
              activeClassId: classId,
              askReminders: !st.settings.notifications.enabled,
            },
          }));
          return { kind: 'joined', classRoom };
        },

        createClass: ({ name, schoolYear, subjects }) => {
          const s = get();
          const userId = s.session.userId;
          if (!userId || !selectIsStaff(s)) return null;
          const id = newId();
          const stamp = now().toISOString();
          const classRoom: ClassRoom = {
            id,
            name: name.trim(),
            code: generateClassCode(
              new Set(Object.values(s.classes).map((c) => c.code)),
              Math.random,
            ),
            ...(schoolYear?.trim() ? { schoolYear: schoolYear.trim() } : {}),
            ownerId: userId,
            archived: false,
            createdAt: stamp,
          };
          const used = new Set<Subject['color']>();
          const rows = subjects.map((subjectName, i): Subject => {
            const color = nextSubjectColor(subjectName, used);
            used.add(color);
            return { id: newId(), classId: id, name: subjectName.trim(), color, sortOrder: i };
          });
          const membership: Membership = {
            id: newId(),
            classId: id,
            userId,
            role: 'TEACHER',
            joinedAt: stamp,
          };
          // Rolling back takes the creator out of the class, which hides it again.
          send(
            { type: 'CLASS_CREATED', classId: id, classRoom, subjects: rows, membership },
            { type: 'MEMBERSHIP_REMOVED', classId: id, membershipId: membership.id, userId },
          );
          set((st) => ({ ui: { ...st.ui, activeClassId: id } }));
          return classRoom;
        },

        simulate: (kind) => simulateEvent(get(), kind),

        // Saved to the account, so it stays hidden on every device.
        dismissNotice: (assignmentId) => {
          const userId = get().session.userId;
          if (!userId) return;
          // Applied at once on this device, then saved. Applying it twice changes nothing.
          const event: RealtimeEvent = { type: 'NOTICE_DISMISSED', userId, assignmentId };
          set((s) => applyEvent(s, event));
          send(event);
        },
      }),
      {
        name: STORAGE_KEY,
        // Each bump re-seeds demo data and keeps settings (see migratePersisted).
        // Version 7: the demo's names and sk.ac.th addresses; everyone starts signed out.
        version: 7,
        migrate: migratePersisted,
        // Nothing is written until the saved state has been read, so an early set() (such as an
        // effect on mount) can't save defaults over the user's settings.
        storage: createJSONStorage(() => ({
          getItem: (key) => localStorage.getItem(key),
          setItem: (key, value) => {
            if (useAppStore.persist.hasHydrated()) localStorage.setItem(key, value);
          },
          removeItem: (key) => localStorage.removeItem(key),
        })),
        // Rehydrated in <Providers> after mount, so the first client render matches the server.
        skipHydration: true,
        partialize: ({ ui: _ui, dev: { roleOverride, latencyMs, thresholds }, ...rest }) => ({
          ...rest,
          dev: { roleOverride, latencyMs, thresholds },
        }),
        // One level deeper than the default shallow merge, so new setting keys survive old saves.
        merge: (persisted, current) => {
          const p = (persisted ?? {}) as Partial<AppState>;
          return {
            ...current,
            ...p,
            settings: { ...current.settings, ...p.settings, ...themesFromAccent(p.settings) },
            dev: { ...current.dev, ...p.dev, log: [] },
          };
        },
      },
    ),
    { name: 'myskhw', enabled: process.env.NODE_ENV === 'development' },
  ),
);

/**
 * Subscribes the store to the current user's channels: their own, each class's, and a class's
 * teacher channel only where their effective role can view rosters. Returns the unsubscribe.
 */
export function connectRealtime(): () => void {
  const s = useAppStore.getState();
  const userId = s.session.userId;
  if (!userId) return () => {};
  const classes = Object.values(s.memberships)
    .filter((m) => m.userId === userId)
    .map((m) => ({
      classId: m.classId,
      teaches: can(roleInClass(s, m.classId), 'completions.viewRoster'),
    }));
  realtime.onResync?.(() => void syncFromServer());
  // Free plan: only people who see rosters hold a live connection.
  realtime.setLive?.(isLive(s));
  const unsubscribers = channelsForMember(userId, classes).map((channel) =>
    realtime.subscribe(channel, (e) => useAppStore.getState().applyEnvelope(e)),
  );
  if (!USE_SUPABASE) return () => unsubscribers.forEach((u) => u());
  // Everyone checks for changes while the app is on screen and on coming back to it; for teachers
  // this also repairs broadcasts the realtime quota dropped.
  const visible = () => document.visibilityState === 'visible';
  const poll = setInterval(() => visible() && void refreshFromServer(), CHECK_MS);
  let hiddenAt = 0;
  const onVisibility = () => {
    if (!visible()) hiddenAt = now().getTime();
    else if (hiddenAt && now().getTime() - hiddenAt > 30_000) void refreshFromServer();
  };
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    unsubscribers.forEach((u) => u());
    clearInterval(poll);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

/** Real backend: how often the app on screen asks the server what changed. */
const CHECK_MS = 5 * 60_000;
/**
 * A light check stands in for a full load for this long: 30 minutes for teachers (it also repairs
 * a roster that missed a dropped broadcast), 12 hours for everyone else.
 */
const fullEvery = (live: boolean) => (live ? 30 : 12 * 60) * 60_000;

/** Teachers (and co-teachers) watch progress live; students and managers check in. */
const isLive = (s: AppState) =>
  Object.values(s.memberships).some(
    (m) =>
      m.userId === s.session.userId && can(roleInClass(s, m.classId), 'completions.viewRoster'),
  );

/**
 * Persist migration: keeps only the user's settings (demo data re-seeds from the current seed) and
 * the merge maps accent presets saved before themes existed. Exported for tests.
 */
export function migratePersisted(persisted: unknown): Partial<AppState> {
  const settings = (persisted as Partial<AppState> | null)?.settings;
  return settings ? { settings } : {};
}

/** Saved settings with an accent preset and no themes map to the nearest themes for it. */
function themesFromAccent(saved: object | undefined): Partial<Settings> {
  const accent = (saved as { accent?: unknown } | undefined)?.accent;
  if (!saved || 'lightTheme' in saved || typeof accent !== 'string') return {};
  const [lightTheme, darkTheme] = FROM_ACCENT[accent] ?? [DEFAULT_LIGHT, DEFAULT_DARK];
  return { lightTheme, darkTheme };
}

/** Google Calendar sync state from the server; the mock keeps its local state. */
async function loadGoogle() {
  const state = await googleCalendar.load();
  if (state === undefined) return;
  useAppStore.setState((s) => ({
    settings: {
      ...s.settings,
      googleCalendar: state ?? {
        status: 'disconnected',
        options: s.settings.googleCalendar.options,
      },
    },
  }));
}

/** Reminder settings as saved on the server, so a new phone shows what's really on. */
async function loadNotifications() {
  const mine = useAppStore.getState().settings.notifications;
  const saved = await loadPushPrefs(mine);
  if (saved && JSON.stringify(saved) !== JSON.stringify(mine))
    useAppStore.setState((s) => ({ settings: { ...s.settings, notifications: saved } }));
}

/**
 * Hidden notices: the account's, merged with this device's. Notices hidden only on this device are
 * sent up once. If the load fails, this device's list stays as it is.
 */
async function loadDismissals() {
  const saved = await data.loadDismissals();
  const userId = useAppStore.getState().session.userId;
  if (!saved || !userId) return;
  const local = useAppStore.getState().dismissedNotices[userId] ?? [];
  useAppStore.setState((s) => ({
    dismissedNotices: { ...s.dismissedNotices, [userId]: [...new Set([...local, ...saved])] },
  }));
  const assignments = useAppStore.getState().assignments;
  for (const assignmentId of local)
    if (!saved.includes(assignmentId) && assignments[assignmentId])
      send({ type: 'NOTICE_DISMISSED', userId, assignmentId });
}

const adoptCalendarLink = ({ token, ics }: { token: string; ics: Settings['ics'] }) =>
  useAppStore.setState((s) => ({ settings: { ...s.settings, calendarToken: token, ics } }));

/**
 * Real backend: load the signed-in user's rows from the server and make them the store's data.
 * Called after sign-in and on each visit. A failed load keeps the current data rather than signing out.
 */
async function syncFromServer(): Promise<void> {
  const epoch = signOuts;
  // Offline changes first, so the load doesn't hide them; still offline: keep what's here.
  if (!(await flushOutbox())) return;
  try {
    // The stamps first: a change made during the load then shows up at the next check.
    const versions = await data.syncVersions();
    const snapshot = await loadSnapshot();
    // Signed out while this was loading (a shared computer): what came back stays out.
    if (epoch !== signOuts) return;
    useAppStore.getState().adoptSnapshot(snapshot);
    useAppStore.setState({
      sync: { userId: snapshot?.userId ?? null, versions, at: now().getTime() },
    });
    if (snapshot) {
      await Promise.all([
        data.calendarLink().then(adoptCalendarLink),
        loadGoogle(),
        loadNotifications(),
        loadDismissals(),
      ]);
      // Signed out during these: clear what they brought back (the calendar link, settings).
      if (epoch !== signOuts) useAppStore.getState().signOut();
    }
  } catch (e) {
    // Offline is already on screen (the banner); anything else says the data may be old.
    if (!isNetworkError(e)) useToasts.getState().failLoad(() => void syncFromServer());
  }
}

/**
 * Used on open and by the periodic check. If nothing visible changed since the last full load (same
 * user and stamps, recent enough), only the counts are fetched; otherwise a full load. A failed
 * check stays quiet and keeps the data.
 */
export async function refreshFromServer(): Promise<void> {
  const s = useAppStore.getState();
  const fresh =
    s.session.userId !== null &&
    s.sync.userId === s.session.userId &&
    now().getTime() - s.sync.at < fullEvery(isLive(s));
  if (!fresh) return syncFromServer();
  if (!(await flushOutbox())) return;
  try {
    if ((await data.syncVersions()) !== s.sync.versions) return syncFromServer();
    const stats = await data.loadStats();
    useAppStore.setState((st) =>
      st.session.userId === s.session.userId ? { stats: { ...st.stats, ...stats } } : {},
    );
  } catch {}
}

/**
 * Server-answered actions (preview, join, create a class, co-teachers). On the mock they are the
 * store's own actions. With the real backend they call the RPC, then reload the user's data. A
 * failure shows "Couldn't save" with Retry and answers as if nothing happened.
 */
export const serverActions = {
  async previewClass(code: string): Promise<ClassPreview | null> {
    if (!USE_SUPABASE) return useAppStore.getState().previewClass(code);
    try {
      const p = await data.previewClass(normalizeCode(code));
      if (!p) return null;
      const { id, name, schoolYear, teacher, students, subjects, dueThisWeek } = p;
      const classRoom: ClassRoom = {
        id,
        name,
        code: normalizeCode(code),
        ...(schoolYear ? { schoolYear } : {}),
        ownerId: '',
        archived: false,
        createdAt: '',
      };
      return { classRoom, teacher, students, subjects, dueThisWeek };
    } catch {
      return null;
    }
  },

  async joinClass(code: string): Promise<JoinResult> {
    if (!USE_SUPABASE) return useAppStore.getState().joinClass(code);
    try {
      // One lookup: a wrong code counts once toward the join limit.
      const r = await data.joinClass(normalizeCode(code));
      if (r.kind === 'notFound' || !r.classId) return { kind: 'notFound' };
      const classId = r.classId;
      await syncFromServer();
      if (r.kind === 'joined')
        useAppStore.setState((s) => ({
          ui: { ...s.ui, activeClassId: classId, askReminders: !s.settings.notifications.enabled },
        }));
      // A co-teacher request doesn't load the class; its public preview names it.
      const classRoom =
        useAppStore.getState().classes[classId] ??
        (await serverActions.previewClass(code))?.classRoom;
      return classRoom ? { kind: r.kind, classRoom } : { kind: 'notFound' };
    } catch {
      useToasts.getState().fail(() => void serverActions.joinClass(code));
      return { kind: 'notFound' };
    }
  },

  async createClass(input: NewClassInput): Promise<ClassRoom | null> {
    if (!USE_SUPABASE) return useAppStore.getState().createClass(input);
    try {
      const used = new Set<Subject['color']>();
      const subjects = input.subjects.map((name) => {
        const color = nextSubjectColor(name, used);
        used.add(color);
        return { name: name.trim(), color };
      });
      const id = await data.createClass(input.name.trim(), input.schoolYear ?? '', subjects);
      await syncFromServer();
      useAppStore.getState().setActiveClass(id);
      return useAppStore.getState().classes[id] ?? null;
    } catch {
      useToasts.getState().fail(() => void serverActions.createClass(input));
      return null;
    }
  },

  async addCoTeacher(classId: ID, email: string): Promise<AddCoTeacherResult> {
    if (!USE_SUPABASE) return useAppStore.getState().addCoTeacher(classId, email);
    try {
      const result = await data.addCoTeacher(classId, email.trim().toLowerCase());
      if (result === 'added') await syncFromServer();
      return result;
    } catch {
      return 'notAllowed';
    }
  },

  /** Subscribe link: a new token; old subscriptions stop updating. */
  async resetCalendarToken(): Promise<void> {
    if (!USE_SUPABASE) return useAppStore.getState().resetCalendarToken();
    try {
      adoptCalendarLink(await data.calendarLink(true));
    } catch {
      useToasts.getState().fail(() => void serverActions.resetCalendarToken());
    }
  },

  /** Delete account: false when the user still owns active classes or it failed. */
  async deleteAccount(): Promise<boolean> {
    if (!USE_SUPABASE) return useAppStore.getState().deleteAccount();
    try {
      if ((await data.deleteAccount()) === 'ownsClasses') return false;
      useAppStore.getState().signOut(); // also clears their data from this device
      return true;
    } catch {
      useToasts.getState().fail(() => void serverActions.deleteAccount());
      return false;
    }
  },

  async resolveCoTeacherRequest(requestId: ID, approve: boolean): Promise<boolean> {
    if (!USE_SUPABASE) return useAppStore.getState().resolveCoTeacherRequest(requestId, approve);
    try {
      await data.resolveCoTeacherRequest(requestId, approve);
      await syncFromServer();
      return true;
    } catch {
      useToasts
        .getState()
        .fail(() => void serverActions.resolveCoTeacherRequest(requestId, approve));
      return false;
    }
  },
};
