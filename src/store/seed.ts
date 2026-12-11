// Demo data. Everything is relative to `now`, so the demo never goes stale. Deterministic (fixed
// ids, seeded PRNG), so tests can assert exact numbers.
import { addDays, addMinutes, set, startOfDay } from 'date-fns';
import { dayKey } from '@/domain/dates';
import { NEUTRAL_SUBJECTS, SUBJECT_PALETTE } from '@/domain/subjects';
import { MAIN_CLASS_ID } from './demo';
import type {
  Assignment,
  BellPeriod,
  ClassRoom,
  CoTeacherRequest,
  Completion,
  EntityData,
  ID,
  ItemType,
  Membership,
  PersonalOverride,
  PersonalTask,
  PlanBlock,
  Role,
  Subject,
  TimetableSettings,
  TimetableSlot,
  User,
  Workload,
} from '@/domain/types';

/** Peter's role in the main class. STUDENT for the pre-login hub. */
export const DEMO_ROLE: Role = 'STUDENT';

export const DEMO_USER_ID = 'u-alex';
const ROBOTICS_CLASS_ID = 'c-robotics';

export interface SeedData extends EntityData {
  timetable: Record<ID, TimetableSlot>;
  timetableSettings: Record<ID, TimetableSettings>;
  bellSchedule: BellPeriod[];
  coTeacherRequests: Record<ID, CoTeacherRequest>;
  /** The user's own day plans. */
  planBlocks: Record<ID, PlanBlock>;
}

const OWNER_ID = 'u-alvarez';

/** A student's school address: first name + the surname's first 3 letters ("peter.par@…"). */
const studentEmail = (fullName: string) => {
  const [first = '', last = ''] = fullName.toLowerCase().split(' ');
  return `${first}.${last.slice(0, 3)}@student.sk.ac.th`;
};

// Classmates (27): characters from shows, films and anime. The ids are placeholder names, kept so
// tests and scripts/landing-shots.mts stay stable. Hermione and
// Tenya are the managers; Hiro runs Robotics and Bulma the Science Club.
const CLASSMATES: [id: string, name: string][] = [
  ['u-mia', 'Hermione Granger'],
  ['u-sam', 'Tenya Iida'],
  ['u-jordan', 'Hiro Hamada'],
  ['u-kan', 'Nobita Nobi'],
  ['u-dee', 'Shikamaru Nara'],
  ['u-niran', 'Naruto Uzumaki'],
  ['u-ploy', 'Sakura Haruno'],
  ['u-tan', 'Izuku Midoriya'],
  ['u-emma', 'Bulma Briefs'],
  ['u-arthit', 'Conan Edogawa'],
  ['u-pim', 'Shizuka Minamoto'],
  ['u-leo', 'Jimmy Neutron'],
  ['u-nok', 'Anya Forger'],
  ['u-ben', 'Ben Tennyson'],
  ['u-fah', 'Senku Ishigami'],
  ['u-krit', 'Bart Simpson'],
  ['u-ava', 'Wednesday Addams'],
  ['u-pete', 'Percy Jackson'],
  ['u-mint', 'Luna Lovegood'],
  ['u-oscar', 'Shinji Ikari'],
  ['u-bua', 'Kim Possible'],
  ['u-chai', 'Marty McFly'],
  ['u-lily', 'Katniss Everdeen'],
  ['u-top', 'Edward Elric'],
  ['u-june', 'Chihiro Ogino'],
  ['u-max', 'Dustin Henderson'],
  ['u-ice', 'Usagi Tsukino'],
];

/** Students who never check anything off, so the teacher overview has someone "behind". */
export const BEHIND_IDS = ['u-kan', 'u-dee', 'u-krit'] as const;

// Deterministic PRNG (mulberry32) so completions are the same on every seed.
function prng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const byId = <T extends { id: ID }>(rows: T[]): Record<ID, T> =>
  Object.fromEntries(rows.map((r) => [r.id, r]));

type ItemSpec = {
  id: string;
  type: ItemType;
  subject: string | null; // subject id suffix, null = class-wide
  title: string;
  day: number | null; // offset from today; null = no due date
  time?: [number, number]; // local time; omitted = all-day
  end?: [number, number]; // EVENT end time
  workload?: Workload;
  location?: string;
  description?: string;
  classId?: ID;
};

const ITEMS: ItemSpec[] = [
  {
    id: 'essay-outline',
    type: 'HOMEWORK',
    subject: 'history',
    title: 'Essay outline',
    day: -3,
    time: [23, 59],
    workload: 2,
  },
  {
    id: 'problem-set-4',
    type: 'HOMEWORK',
    subject: 'math',
    title: 'Problem set 4',
    day: -2,
    time: [23, 59],
    workload: 2,
  },
  {
    id: 'vocab-quiz',
    type: 'QUIZ',
    subject: 'english',
    title: 'Vocabulary quiz',
    day: -1,
    time: [8, 0],
    workload: 1,
  },
  {
    id: 'lab-report',
    type: 'HOMEWORK',
    subject: 'chem',
    title: 'Lab report: titration',
    day: 0,
    time: [15, 30],
    workload: 3,
    description:
      "Write up results from Tuesday's lab. **Include** the error analysis.\n\n- Data table\n- Graph\n- *Two* sources of error",
  },
  {
    id: 'worksheet-5-2',
    type: 'HOMEWORK',
    subject: 'math',
    title: 'Worksheet 5.2',
    day: 0,
    workload: 2,
  },
  {
    id: 'read-ch4',
    type: 'HOMEWORK',
    subject: 'physics',
    title: 'Read chapter 4',
    day: 1,
    workload: 1,
  },
  {
    id: 'unit3-test',
    type: 'TEST',
    subject: 'bio',
    title: 'Unit 3 test',
    day: 2,
    time: [8, 0],
    workload: 5,
  },
  {
    id: 'kinematics-quiz',
    type: 'QUIZ',
    subject: 'physics',
    title: 'Kinematics quiz',
    day: 2,
    time: [10, 30],
    workload: 4,
  },
  {
    id: 'timeline-poster',
    type: 'PROJECT',
    subject: 'history',
    title: 'Timeline poster',
    day: 2,
    time: [23, 59],
    workload: 5,
  },
  {
    id: 'essay-draft',
    type: 'HOMEWORK',
    subject: 'english',
    title: 'Essay draft: My hometown',
    day: 3,
    time: [23, 59],
    workload: 3,
  },
  {
    id: 'map-labelling',
    type: 'HOMEWORK',
    subject: 'geo',
    title: 'Map labelling',
    day: 4,
    workload: 2,
  },
  {
    id: 'still-life',
    type: 'PROJECT',
    subject: 'art',
    title: 'Still-life sketch',
    day: 5,
    time: [23, 59],
    workload: 3,
  },
  {
    id: 'ch5-test',
    type: 'TEST',
    subject: 'math',
    title: 'Chapter 5 test',
    day: 7,
    time: [9, 40],
    workload: 4,
  },
  {
    id: 'balancing',
    type: 'HOMEWORK',
    subject: 'chem',
    title: 'Balancing equations',
    day: 8,
    time: [23, 59],
    workload: 2,
  },
  {
    id: 'periodic-quiz',
    type: 'QUIZ',
    subject: 'chem',
    title: 'Periodic table quiz',
    day: 10,
    time: [9, 40],
    workload: 2,
  },
  {
    id: 'catapult',
    type: 'PROJECT',
    subject: 'physics',
    title: 'Build a catapult',
    day: 12,
    time: [23, 59],
    workload: 5,
  },
  {
    id: 'fitness-log',
    type: 'HOMEWORK',
    subject: 'pe',
    title: 'Fitness log',
    day: 14,
    workload: 1,
  },
  {
    id: 'book-review',
    type: 'PROJECT',
    subject: 'english',
    title: 'Book review',
    day: 21,
    time: [23, 59],
    workload: 4,
  },
  {
    id: 'sketchbook',
    type: 'HOMEWORK',
    subject: 'art',
    title: 'Sketchbook: 10 drawings',
    day: null,
    workload: 2,
  },
  // Events
  {
    id: 'field-trip',
    type: 'EVENT',
    subject: null,
    title: 'Field trip',
    day: 1,
    time: [9, 0],
    end: [12, 0],
    location: 'Science museum',
  },
  {
    id: 'parent-meeting',
    type: 'EVENT',
    subject: null,
    title: 'Parent meeting',
    day: 6,
    time: [17, 0],
    end: [18, 30],
    location: 'Main hall',
  },
  { id: 'sports-day', type: 'EVENT', subject: null, title: 'Sports day', day: 9 },
  // Announcements: pinned notices, not tasks
  { id: 'no-lab', type: 'ANNOUNCEMENT', subject: 'chem', title: 'No lab tomorrow', day: 1 },
  {
    id: 'library-books',
    type: 'ANNOUNCEMENT',
    subject: null,
    title: 'Bring your library books back',
    day: null,
  },
  // Robotics Club
  {
    id: 'line-follower',
    type: 'PROJECT',
    subject: 'prog',
    title: 'Line-follower code',
    day: 3,
    time: [23, 59],
    workload: 3,
    classId: ROBOTICS_CLASS_ID,
  },
  {
    id: 'solder-kit',
    type: 'HOMEWORK',
    subject: 'elec',
    title: 'Solder practice kit',
    day: 6,
    workload: 2,
    classId: ROBOTICS_CLASS_ID,
  },
];

/** Items Peter has already checked off. */
const ALEX_DONE = ['problem-set-4', 'vocab-quiz'];

export function createSeed(now: Date): SeedData {
  const today = startOfDay(now);
  const iso = (d: Date) => d.toISOString();
  const onDay = (offset: number, [h, m]: [number, number] = [0, 0]) =>
    set(addDays(today, offset), { hours: h, minutes: m, seconds: 0, milliseconds: 0 });
  const createdAt = iso(addDays(today, -30));

  // Users
  const users: User[] = [
    {
      id: DEMO_USER_ID,
      email: 'peter.par@student.sk.ac.th',
      fullName: 'Peter Parker',
      username: 'peter_par',
      avatarColor: 'blue',
      createdAt,
    },
    {
      id: OWNER_ID,
      email: 'jennifer.h@sk.ac.th',
      fullName: 'Ms. Honey',
      username: 'ms_honey',
      avatarColor: 'violet',
      createdAt,
    },
    {
      id: 'u-chen',
      email: 'tony.s@sk.ac.th',
      fullName: 'Mr. Stark',
      username: 'mr_stark',
      avatarColor: 'teal',
      createdAt,
    },
    {
      id: 'u-suda',
      email: 'valerie.f@sk.ac.th',
      fullName: 'Ms. Frizzle',
      username: 'ms_frizzle',
      avatarColor: 'green',
      createdAt,
    },
    {
      id: 'u-okafor',
      email: 'satoru.g@sk.ac.th',
      fullName: 'Mr. Gojo',
      username: 'mr_gojo',
      avatarColor: 'rust',
      createdAt,
    },
    ...CLASSMATES.map(([id, fullName], i): User => ({
      id,
      email: studentEmail(fullName),
      fullName,
      username: studentEmail(fullName).split('@')[0]!.replace('.', '_'),
      avatarColor: SUBJECT_PALETTE[i % SUBJECT_PALETTE.length]!,
      createdAt,
    })),
  ];

  // Classes: the 4 demo codes
  const classes: ClassRoom[] = [
    {
      id: MAIN_CLASS_ID,
      name: 'Grade 10, Section B',
      code: 'K7Q4MX',
      schoolYear: '2026-27',
      ownerId: 'u-alvarez',
      archived: false,
      createdAt,
    },
    {
      id: ROBOTICS_CLASS_ID,
      name: 'Robotics Club',
      code: 'H3RT9B',
      ownerId: 'u-chen',
      archived: false,
      createdAt,
    },
    {
      id: 'c-science-club',
      name: 'Science Club',
      code: 'B6ZW2P',
      schoolYear: '2026-27',
      ownerId: 'u-suda',
      archived: false,
      createdAt,
    },
    {
      id: 'c-g11a',
      name: 'Grade 11, Section A',
      code: 'A9GEBR',
      schoolYear: '2026-27',
      ownerId: OWNER_ID,
      archived: false,
      createdAt,
    },
  ];

  // Subjects
  const mainSubjects: [key: string, name: string, teacherName?: string][] = [
    ['math', 'Math', 'Mr. Stark'],
    ['physics', 'Physics', 'Mr. Gojo'],
    ['chem', 'Chemistry'],
    ['bio', 'Biology'],
    ['english', 'English'],
    ['history', 'History'],
    ['geo', 'Geography'],
    ['art', 'Art'],
    ['pe', 'PE'],
  ];
  const subjects: Subject[] = [
    ...mainSubjects.map(([key, name, teacherName], i): Subject => ({
      id: `s-${key}`,
      classId: MAIN_CLASS_ID,
      name,
      color: NEUTRAL_SUBJECTS.has(key) ? 'neutral' : SUBJECT_PALETTE[i]!,
      sortOrder: i,
      ...(teacherName ? { teacherName } : {}),
    })),
    { id: 's-prog', classId: ROBOTICS_CLASS_ID, name: 'Programming', color: 'blue', sortOrder: 0 },
    { id: 's-elec', classId: ROBOTICS_CLASS_ID, name: 'Electronics', color: 'teal', sortOrder: 1 },
  ];

  // Memberships: main class = teacher + Peter + 27 classmates (28 eligible)
  const member = (classId: ID, userId: ID, role: Role): Membership => ({
    id: `m-${classId}-${userId}`,
    classId,
    userId,
    role,
    joinedAt: createdAt,
  });
  const managers = new Set(['u-mia', 'u-sam']);
  // Ms. Honey teaches three classes: owner of Grade 10 B and Grade 11 A, co-teacher in Robotics.
  // Mr. Stark co-teaches Grade 10 B.
  const memberships: Membership[] = [
    member(MAIN_CLASS_ID, OWNER_ID, 'TEACHER'),
    member(MAIN_CLASS_ID, 'u-chen', 'TEACHER'),
    member(MAIN_CLASS_ID, DEMO_USER_ID, DEMO_ROLE),
    ...CLASSMATES.map(([id]) =>
      member(MAIN_CLASS_ID, id, managers.has(id) ? 'STUDENT_MANAGER' : 'STUDENT'),
    ),
    member(ROBOTICS_CLASS_ID, 'u-chen', 'TEACHER'),
    member(ROBOTICS_CLASS_ID, DEMO_USER_ID, 'STUDENT'),
    member(ROBOTICS_CLASS_ID, 'u-jordan', 'STUDENT_MANAGER'),
    member(ROBOTICS_CLASS_ID, 'u-ben', 'STUDENT'),
    member(ROBOTICS_CLASS_ID, 'u-fah', 'STUDENT'),
    member(ROBOTICS_CLASS_ID, 'u-oscar', 'STUDENT'),
    member(ROBOTICS_CLASS_ID, OWNER_ID, 'TEACHER'),
    member('c-science-club', 'u-suda', 'TEACHER'),
    member('c-science-club', 'u-emma', 'STUDENT_MANAGER'),
    member('c-science-club', 'u-leo', 'STUDENT'),
    member('c-g11a', OWNER_ID, 'TEACHER'),
    member('c-g11a', 'u-suda', 'TEACHER'),
  ];

  // Assignments
  const assignments: Assignment[] = ITEMS.map((s): Assignment => {
    const isTaskless = s.type === 'EVENT' || s.type === 'ANNOUNCEMENT';
    const due = s.day === null ? null : onDay(s.day, s.time);
    return {
      id: `a-${s.id}`,
      classId: s.classId ?? MAIN_CLASS_ID,
      title: s.title,
      type: s.type,
      subjectId: s.subject ? `s-${s.subject}` : null,
      dueDate: due ? iso(due) : null,
      allDay: s.time === undefined,
      workload: isTaskless ? null : (s.workload ?? 1),
      createdBy: s.classId === ROBOTICS_CLASS_ID ? 'u-jordan' : 'u-mia',
      createdAt: iso(addDays(today, Math.min(s.day ?? 0, 0) - 5)),
      ...(s.description ? { description: s.description } : {}),
      ...(s.end && s.day !== null ? { endDate: iso(onDay(s.day, s.end)) } : {}),
      ...(s.location ? { location: s.location } : {}),
      ...(s.id === 'kinematics-quiz'
        ? { updatedBy: 'u-sam', updatedAt: iso(addMinutes(now, -120)) }
        : {}),
    };
  });

  // Completions: past items high, today medium, future low; 3 students always behind.
  const rand = prng(42);
  const completions: Completion[] = [];
  const eligible = new Map<ID, ID[]>();
  for (const m of memberships) {
    if (m.role === 'TEACHER' || m.userId === DEMO_USER_ID) continue;
    if ((BEHIND_IDS as readonly string[]).includes(m.userId)) continue;
    eligible.set(m.classId, [...(eligible.get(m.classId) ?? []), m.userId]);
  }
  for (const a of assignments) {
    if (a.workload === null) continue; // announcements and events have no progress
    const offset = ITEMS.find((s) => `a-${s.id}` === a.id)?.day ?? 5;
    const rate = offset < 0 ? 0.75 : offset === 0 ? 0.45 : offset <= 3 ? 0.2 : 0.05;
    let minutesAgo = 20;
    for (const userId of eligible.get(a.classId) ?? []) {
      if (rand() >= rate) continue;
      minutesAgo += 17 + Math.floor(rand() * 90);
      completions.push({
        id: `k-${a.id}-${userId}`,
        assignmentId: a.id,
        userId,
        completedAt: iso(addMinutes(now, -minutesAgo)),
      });
    }
  }
  ALEX_DONE.forEach((key, i) =>
    completions.push({
      id: `k-a-${key}-${DEMO_USER_ID}`,
      assignmentId: `a-${key}`,
      userId: DEMO_USER_ID,
      completedAt: iso(addMinutes(now, -(600 + i * 1440))),
    }),
  );

  // Personal due-date overrides
  const assignmentById = byId(assignments);
  const override = (key: string, day: number, time?: [number, number]): PersonalOverride => ({
    id: `o-${key}`,
    assignmentId: `a-${key}`,
    userId: DEMO_USER_ID,
    overrideDueDate: iso(onDay(day, time)),
    allDay: time === undefined,
    seenClassDueDate: assignmentById[`a-${key}`]?.dueDate ?? null,
  });
  // essay-draft moves from Sat to Sun evening; the catapult is finished two days early.
  const overrides = [override('essay-draft', 4, [20, 0]), override('catapult', 10)];

  // Personal tasks
  const task = (
    id: string,
    title: string,
    day: number | null,
    workload: Workload,
    extra: Partial<PersonalTask> = {},
  ): PersonalTask => ({
    id: `p-${id}`,
    userId: DEMO_USER_ID,
    title,
    workload,
    isCompleted: false,
    createdAt,
    dueDate: day === null ? null : iso(onDay(day, extra.allDay === false ? [19, 0] : undefined)),
    allDay: extra.allDay ?? true,
    ...extra,
  });
  const personalTasks = [
    task('graph-paper', 'Buy graph paper', 0, 1),
    task('study-unit3', 'Study for Unit 3 test', 1, 3, {
      allDay: false,
      notes: 'Chapters 7–9, flashcards',
    }),
    task('library-book', 'Return library book', 3, 1),
    task('print-handout', 'Print lab handout', -1, 1, {
      isCompleted: true,
      completedAt: iso(addMinutes(now, -900)),
    }),
  ];

  // Timetable: Mon–Fri, periods 1–9 of 50 minutes from 08:30 to 16:00. Lunch is one of them
  // and moves: period 4 on Mon, Tue and Thu, period 5 on Wed and Fri. A few free periods.
  const rooms: Record<string, string> = {
    math: 'R204',
    physics: 'Lab 1',
    chem: 'Lab 2',
    bio: 'Lab 3',
    english: 'R110',
    history: 'R205',
    geo: 'R206',
    art: 'Art room',
    pe: 'Gym',
  };
  const PERIODS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const LUNCH = { 1: 4, 2: 4, 3: 5, 4: 4, 5: 5 } as const;
  const timetable: TimetableSlot[] = [];
  for (let day = 1; day <= 5; day++) {
    for (const period of PERIODS) {
      if ((day + period) % 7 === 0 || LUNCH[day as keyof typeof LUNCH] === period) continue; // free, lunch
      const [key] = mainSubjects[(day * 3 + period) % mainSubjects.length]!;
      timetable.push({
        id: `t-${day}-${period}`,
        classId: MAIN_CLASS_ID,
        dayOfWeek: day as TimetableSlot['dayOfWeek'],
        periodNumber: period,
        subjectId: `s-${key}`,
        roomNumber: rooms[key]!,
      });
    }
  }
  const bells: [string, string][] = [
    ['08:30', '09:20'],
    ['09:20', '10:10'],
    ['10:10', '11:00'],
    ['11:00', '11:50'],
    ['11:50', '12:40'],
    ['12:40', '13:30'],
    ['13:30', '14:20'],
    ['14:20', '15:10'],
    ['15:10', '16:00'],
  ];
  const bellSchedule: BellPeriod[] = bells.map(([start, end], i) => ({
    classId: MAIN_CLASS_ID,
    periodNumber: PERIODS[i]!,
    start,
    end,
  }));

  return {
    users: byId(users),
    classes: byId(classes),
    subjects: byId(subjects),
    memberships: byId(memberships),
    assignments: assignmentById,
    completions: byId(completions),
    overrides: byId(overrides),
    personalTasks: byId(personalTasks),
    timetable: byId(timetable),
    timetableSettings: {
      [MAIN_CLASS_ID]: {
        classId: MAIN_CLASS_ID,
        includeSaturday: false,
        includeSunday: false,
        lunch: LUNCH,
      },
      [ROBOTICS_CLASS_ID]: {
        classId: ROBOTICS_CLASS_ID,
        includeSaturday: true,
        includeSunday: false,
      },
    },
    bellSchedule,
    // Tomorrow after school: studying for the Unit 3 test, then the reading.
    planBlocks: byId([
      {
        id: 'b-unit3-test',
        userId: DEMO_USER_ID,
        assignmentId: 'a-unit3-test',
        day: dayKey(onDay(1)),
        start: 16 * 60 + 30,
        minutes: 90,
      },
      {
        id: 'b-read-ch4',
        userId: DEMO_USER_ID,
        assignmentId: 'a-read-ch4',
        day: dayKey(onDay(1)),
        start: 18 * 60 + 15,
        minutes: 30,
      },
    ]),
    // Mr. Gojo asked to co-teach Grade 10 B; the owner sees it on the Class page.
    coTeacherRequests: {
      'r-okafor': {
        id: 'r-okafor',
        classId: MAIN_CLASS_ID,
        userId: 'u-okafor',
        createdAt: iso(addMinutes(now, -180)),
      },
    },
  };
}
