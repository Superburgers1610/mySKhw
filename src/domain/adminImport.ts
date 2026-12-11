// Class lists for the admin panel: pasted rows of "email, class, role" become placements.
// Whatever the school exports (a spreadsheet copied as tabs, or CSV), one person per line.
import type { ID, Role } from './types';

export type ImportProblem = 'email' | 'class' | 'ambiguous' | 'role' | 'duplicate';

export interface ImportRow {
  /** 1-based line in the pasted text, for the preview. */
  line: number;
  email: string;
  className: string;
  role: Role;
  /** "owner" (homeroom teacher): a teacher who owns the class. */
  owner: boolean;
  classId: ID | null;
  problem: ImportProblem | null;
}

const ROLES: Record<string, { role: Role; owner: boolean }> = {
  '': { role: 'STUDENT', owner: false },
  student: { role: 'STUDENT', owner: false },
  นักเรียน: { role: 'STUDENT', owner: false },
  manager: { role: 'STUDENT_MANAGER', owner: false },
  'student manager': { role: 'STUDENT_MANAGER', owner: false },
  ตัวแทนห้อง: { role: 'STUDENT_MANAGER', owner: false },
  หัวหน้าห้อง: { role: 'STUDENT_MANAGER', owner: false }, // older spelling, also accepted
  teacher: { role: 'TEACHER', owner: false },
  'co-teacher': { role: 'TEACHER', owner: false },
  ครู: { role: 'TEACHER', owner: false },
  owner: { role: 'TEACHER', owner: true },
  'homeroom teacher': { role: 'TEACHER', owner: true },
  ครูประจำชั้น: { role: 'TEACHER', owner: true },
};

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const squash = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
/** One line's cells: tabs (a spreadsheet paste), else semicolons, else commas outside quotes. */
function cells(line: string): string[] {
  const sep = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
  const out = [''];
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === sep && !quoted) out.push('');
    else out[out.length - 1] += ch;
  }
  return out.map((c) => c.trim());
}

/**
 * Parses a pasted class list. Classes match by name (ignoring case and extra spaces); archived
 * classes don't count. A first line with no address and no known role word is a header.
 */
export function parseClassList(
  text: string,
  classes: readonly { id: ID; name: string; archived: boolean }[],
): ImportRow[] {
  const byName = new Map<string, ID[]>();
  for (const c of classes)
    if (!c.archived) byName.set(squash(c.name), [...(byName.get(squash(c.name)) ?? []), c.id]);
  const seen = new Set<string>();
  const rows: ImportRow[] = [];
  let first = true;
  text.split(/\r?\n/).forEach((raw, i) => {
    if (!raw.trim()) return;
    const [email = '', className = '', roleWord = ''] = cells(raw);
    const header = first && !email.includes('@') && !ROLES[squash(roleWord)];
    first = false;
    if (header) return;
    const role = ROLES[squash(roleWord)];
    const ids = byName.get(squash(className)) ?? [];
    const address = email.toLowerCase();
    const key = `${address} ${ids[0] ?? squash(className)}`;
    const problem: ImportProblem | null = !EMAIL.test(address)
      ? 'email'
      : !role
        ? 'role'
        : ids.length === 0
          ? 'class'
          : ids.length > 1
            ? 'ambiguous'
            : seen.has(key)
              ? 'duplicate'
              : null;
    seen.add(key);
    rows.push({
      line: i + 1,
      email: address,
      className: className.trim().replace(/\s+/g, ' '),
      role: role?.role ?? 'STUDENT',
      owner: role?.owner ?? false,
      classId: ids.length === 1 ? ids[0]! : null,
      problem,
    });
  });
  return rows;
}

/** The class names a list mentions that don't exist yet, as typed the first time. */
export const missingClasses = (rows: readonly ImportRow[]): string[] => [
  ...new Map(
    rows.filter((r) => r.problem === 'class').map((r) => [squash(r.className), r.className]),
  ).values(),
];
