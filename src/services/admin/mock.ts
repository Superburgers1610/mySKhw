import { emailDomain } from '@/domain/auth';
import { generateClassCode } from '@/domain/classCode';
import { type ClassTimetable, nextBell } from '@/domain/schedule';
import type {
  BellPeriod,
  ClassRoom,
  ID,
  Membership,
  Role,
  Subject,
  TimetableSettings,
  TimetableSlot,
  User,
} from '@/domain/types';
import { now } from '@/lib/clock';
import { newId } from '@/lib/id';
import type { AdminLogEntry, AdminService, PlaceResult, Placement } from '.';

/** The demo's data at the time the admin panel opens, plus the school settings. */
export interface MockAdminSeed {
  me: string;
  classes: ClassRoom[];
  users: User[];
  memberships: Membership[];
  subjects: Subject[];
  slots: TimetableSlot[];
  bells: BellPeriod[];
  timetableSettings: TimetableSettings[];
  /** How many items use each subject (by subject id). */
  items: Record<ID, number>;
  staff: string[];
  admins: string[];
  domains: string[];
}

interface Klass {
  id: ID;
  name: string;
  schoolYear: string | null;
  code: string;
  archived: boolean;
  ownerId: ID | null;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const lower = (s: string) => s.trim().toLowerCase();
const fail = (reason: string): never => {
  throw new Error(reason);
};

/**
 * The admin database functions in memory, with the same rules. A copy of the demo: changes here
 * don't reach the demo's own classes, and a waiting placement stays waiting.
 * In memory only (lost on reload); it exists for the demo and e2e, the real one is SQL.
 */
export function createMockAdmin(): AdminService & { seed(s: MockAdminSeed): void } {
  let me = '';
  let classes: Klass[] = [];
  let users: User[] = [];
  let members: { classId: ID; userId: ID; role: Role }[] = [];
  let pending: { email: string; classId: ID; role: Role; owner: boolean }[] = [];
  let subjects: Subject[] = [];
  let timetables: Record<ID, ClassTimetable> = {};
  let items: Record<ID, number> = {};
  let staff: string[] = [];
  let pattern: string | null = null;
  let admins: string[] = [];
  let domains: string[] = [];
  const log: AdminLogEntry[] = [];
  let seeded = false;

  const note = (action: string, detail: Record<string, unknown>) =>
    log.unshift({ at: now().toISOString(), actor: me, action, detail });
  const klass = (id: ID) => classes.find((c) => c.id === id) ?? fail('noClass');
  const isStaff = (e: string) =>
    staff.includes(e) || (!!pattern && new RegExp(pattern, 'i').test(e));
  const count = (id: ID, role: Role) =>
    members.filter((m) => m.classId === id && m.role === role).length;

  const place = ({ email, classId, role, owner }: Placement): PlaceResult => {
    const e = lower(email);
    const c = classes.find((x) => x.id === classId);
    if (!c) return 'noClass';
    if (!EMAIL.test(e) || !domains.includes(emailDomain(e))) return 'badDomain';
    const teacher = role === 'TEACHER' || owner;
    if (teacher && !isStaff(e)) return 'notStaff';
    if (!teacher && isStaff(e)) return 'staffAsStudent';
    const r: Role = teacher ? 'TEACHER' : role;
    const user = users.find((u) => u.email === e);
    if (!user) {
      pending = pending.filter((p) => !(p.email === e && p.classId === classId));
      pending.push({ email: e, classId, role: r, owner });
      return 'pending';
    }
    if (!teacher && c.ownerId === user.id) return 'notStaff'; // the owner stays a teacher
    const m = members.find((x) => x.classId === classId && x.userId === user.id);
    if (m) m.role = r;
    else members.push({ classId, userId: user.id, role: r });
    if (owner) c.ownerId = user.id;
    return m ? 'updated' : 'added';
  };

  return {
    seed(s) {
      if (seeded) return;
      seeded = true;
      me = s.me;
      classes = s.classes.map((c) => ({
        id: c.id,
        name: c.name,
        schoolYear: c.schoolYear ?? null,
        code: c.code,
        archived: c.archived,
        ownerId: c.ownerId,
      }));
      users = s.users.map((u) => ({ ...u, email: lower(u.email) }));
      members = s.memberships.map(({ classId, userId, role }) => ({ classId, userId, role }));
      subjects = s.subjects.map((x) => ({ ...x }));
      timetables = Object.fromEntries(
        classes.map(({ id }) => [
          id,
          structuredClone({
            slots: s.slots.filter((x) => x.classId === id),
            bells: s.bells.filter((x) => x.classId === id),
            settings: s.timetableSettings.find((x) => x.classId === id) ?? {
              classId: id,
              includeSaturday: false,
              includeSunday: false,
            },
          }),
        ]),
      );
      items = { ...s.items };
      staff = s.staff.map(lower);
      admins = s.admins.map(lower);
      domains = s.domains.map(lower);
    },
    amIAdmin: async () => admins.includes(lower(me)),
    classes: async () =>
      [...classes]
        .sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name))
        .map((c) => ({
          id: c.id,
          name: c.name,
          schoolYear: c.schoolYear,
          code: c.code,
          archived: c.archived,
          ownerName: users.find((u) => u.id === c.ownerId)?.fullName ?? null,
          students: count(c.id, 'STUDENT'),
          managers: count(c.id, 'STUDENT_MANAGER'),
          teachers: count(c.id, 'TEACHER'),
          pending: pending.filter((p) => p.classId === c.id).length,
        })),
    classDetail: async (classId) => {
      const c = classes.find((x) => x.id === classId);
      if (!c) return null;
      return {
        id: c.id,
        name: c.name,
        schoolYear: c.schoolYear,
        code: c.code,
        archived: c.archived,
        members: members
          .filter((m) => m.classId === classId)
          .map((m) => {
            const u = users.find((x) => x.id === m.userId);
            return {
              userId: m.userId,
              name: u?.fullName ?? '',
              email: u?.email ?? '',
              role: m.role,
              owner: c.ownerId === m.userId,
            };
          })
          .sort((a, b) => b.role.localeCompare(a.role) || a.name.localeCompare(b.name)),
        pending: pending
          .filter((p) => p.classId === classId)
          .map(({ email, role, owner }) => ({ email, role, owner })),
        subjects: subjects
          .filter((x) => x.classId === classId)
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map(({ classId: _, ...x }) => ({ ...x, items: items[x.id] ?? 0 })),
        timetable: structuredClone(timetables[classId]!),
      };
    },
    findPeople: async (query) => {
      const q = lower(query);
      if (q.length < 2) return { people: [], pending: [] };
      return {
        people: users
          .filter((u) => u.fullName.toLowerCase().includes(q) || u.email.includes(q))
          .slice(0, 50)
          .map((u) => ({
            userId: u.id,
            name: u.fullName,
            email: u.email,
            staff: isStaff(u.email),
            admin: admins.includes(u.email),
            classes: members
              .filter((m) => m.userId === u.id)
              .map((m) => {
                const c = klass(m.classId);
                return {
                  classId: c.id,
                  className: c.name,
                  role: m.role,
                  owner: c.ownerId === u.id,
                  archived: c.archived,
                };
              }),
          })),
        pending: pending
          .filter((p) => p.email.includes(q))
          .map((p) => ({ ...p, className: klass(p.classId).name })),
      };
    },
    settings: async () => ({ domains, staffPattern: pattern, staff, admins }),
    log: async (before) => log.filter((l) => !before || l.at < before).slice(0, 50),
    createClass: async (name, schoolYear) => {
      const id = newId();
      const code = generateClassCode(new Set(classes.map((c) => c.code)), Math.random);
      classes.push({
        id,
        name: name.trim(),
        schoolYear: schoolYear.trim() || null,
        code,
        archived: false,
        ownerId: null,
      });
      // setup_class's day: nine 50-minute periods from 08:30, lunch the 4th, Monday to Friday.
      const bells: BellPeriod[] = [];
      for (let b = nextBell(bells, id); b && bells.length < 9; b = nextBell(bells, id))
        bells.push(b);
      const lunch = { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4 };
      timetables[id] = {
        slots: [],
        bells,
        settings: { classId: id, includeSaturday: false, includeSunday: false, lunch },
      };
      note('class.create', { classId: id, class: name.trim() });
      return id;
    },
    updateClass: async (classId, name, schoolYear) => {
      const c = klass(classId);
      c.name = name.trim();
      c.schoolYear = schoolYear.trim() || null;
      note('class.update', { classId, class: c.name });
    },
    setArchived: async (classId, archived) => {
      const c = klass(classId);
      c.archived = archived;
      note(archived ? 'class.archive' : 'class.restore', { classId, class: c.name });
    },
    regenerateCode: async (classId) => {
      const c = klass(classId);
      c.code = generateClassCode(new Set(classes.map((x) => x.code)), Math.random);
      note('class.code', { classId, class: c.name });
      return c.code;
    },
    setOwner: async (classId, userId) => {
      const c = klass(classId);
      if (
        !members.some((m) => m.classId === classId && m.userId === userId && m.role === 'TEACHER')
      )
        fail('notTeacher');
      c.ownerId = userId;
      note('class.owner', {
        classId,
        class: c.name,
        email: users.find((u) => u.id === userId)?.email,
      });
    },
    place: async (p) => {
      const result = place(p);
      if (result === 'added' || result === 'updated' || result === 'pending')
        note('person.place', {
          classId: p.classId,
          class: klass(p.classId).name,
          email: lower(p.email),
          role: p.role,
          owner: p.owner,
          result,
        });
      return result;
    },
    placeMany: async (rows) => {
      const out = rows.map((r) => ({ email: r.email, classId: r.classId, result: place(r) }));
      const placed = out.filter((o) => ['added', 'updated', 'pending'].includes(o.result)).length;
      note('person.import', { rows: rows.length, placed });
      return out;
    },
    removeMember: async (classId, userId) => {
      const c = klass(classId);
      if (c.ownerId === userId) c.ownerId = null;
      members = members.filter((m) => !(m.classId === classId && m.userId === userId));
      note('person.remove', {
        classId,
        class: c.name,
        email: users.find((u) => u.id === userId)?.email,
      });
    },
    cancelPlacement: async (email, classId) => {
      pending = pending.filter((p) => !(p.email === lower(email) && p.classId === classId));
      note('person.cancel', { classId, class: klass(classId).name, email: lower(email) });
    },
    saveSubjects: async (classId, list, moveTo) => {
      const c = klass(classId);
      const kept = new Set(list.map((x) => x.id));
      for (const gone of subjects.filter((x) => x.classId === classId && !kept.has(x.id))) {
        const n = items[gone.id] ?? 0;
        if (n && (!moveTo || !kept.has(moveTo))) fail('subjectInUse');
        if (n) items[moveTo!] = (items[moveTo!] ?? 0) + n;
        delete items[gone.id];
      }
      subjects = [
        ...subjects.filter((x) => x.classId !== classId),
        ...list.map((x, i) => ({ ...x, classId, sortOrder: i })),
      ];
      const tt = timetables[classId]!;
      tt.slots = tt.slots.filter((x) => kept.has(x.subjectId)); // the slots cascade
      note('class.subjects', { classId, class: c.name });
    },
    saveTimetable: async (classId, timetable) => {
      const c = klass(classId);
      timetables[classId] = structuredClone(timetable);
      note('class.timetable', { classId, class: c.name });
    },
    setAdmin: async (email, on) => {
      const e = lower(email);
      if (on) {
        if (!EMAIL.test(e)) fail('badEmail');
        if (!admins.includes(e)) admins = [...admins, e].sort();
      } else {
        if (admins.filter((a) => a !== e).length === 0) fail('lastAdmin');
        admins = admins.filter((a) => a !== e);
      }
      note(on ? 'admin.add' : 'admin.remove', { email: e });
    },
    setStaff: async (email, on) => {
      const e = lower(email);
      if (on) {
        if (!EMAIL.test(e)) fail('badEmail');
        if (!staff.includes(e)) staff = [...staff, e].sort();
      } else staff = staff.filter((s) => s !== e);
      note(on ? 'staff.add' : 'staff.remove', { email: e });
    },
    setStaffPattern: async (p) => {
      const next = p.trim() || null;
      if (next) {
        try {
          new RegExp(next, 'i');
        } catch {
          fail('badPattern');
        }
      }
      pattern = next;
      note('settings.staffPattern', { pattern: next });
    },
    setDomains: async (list) => {
      const next = [
        ...new Set(
          list
            .map((d) => lower(d).replace(/^@+/, ''))
            .filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)),
        ),
      ];
      if (next.length === 0) fail('noDomains');
      domains = next;
      note('settings.domains', { domains: next });
    },
  };
}
