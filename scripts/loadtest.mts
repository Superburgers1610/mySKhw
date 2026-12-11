// Load test against the LOCAL Supabase only (npx supabase start). Never point it at production.
//   node scripts/loadtest.mts seed      a school: 75 classes x 40 students, a year of items
//   node scripts/loadtest.mts open      everyone opens the app in a burst (the hub's 13 reads)
//   node scripts/loadtest.mts realtime  everyone online, then a wave of check-offs
//   node scripts/loadtest.mts reminders everyone's daily summary at once (APP=... runs the route)
//   node scripts/loadtest.mts clean     remove every load-test row
// Knobs: CLASSES, PER_CLASS, ITEMS, ONLINE, RATE, SECONDS, CONCURRENCY (env).
import { spawnSync } from 'node:child_process';
import { createECDH, createHmac, randomBytes } from 'node:crypto';
import { RealtimeClient } from '@supabase/realtime-js';

const URL_ = 'http://127.0.0.1:54321';
const KEY = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH'; // the local CLI's fixed demo keys
const JWT_SECRET = 'super-secret-jwt-token-with-at-least-32-characters-long';
const env = (k: string, d: number) => Number(process.env[k] ?? d);
const CLASSES = env('CLASSES', 75);
const PER = env('PER_CLASS', 40);
const ITEMS = env('ITEMS', 250); // a school year: the last 20 are today onwards

function psql(sql: string) {
  const r = spawnSync(
    'docker',
    [
      'exec',
      '-i',
      'supabase_db_mySKhw',
      'psql',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      '-qAt',
    ],
    { input: sql, encoding: 'utf8', maxBuffer: 1 << 28 },
  );
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout.trim();
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');
function jwt(sub: string) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64(
    JSON.stringify({ sub, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 7200 }),
  );
  return `${head}.${body}.${b64(createHmac('sha256', JWT_SECRET).update(`${head}.${body}`).digest())}`;
}

const pct = (xs: number[], p: number) =>
  xs.length
    ? Math.round([...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))]!)
    : NaN;
const summary = (xs: number[]) =>
  `p50 ${pct(xs, 0.5)} ms, p95 ${pct(xs, 0.95)} ms, max ${pct(xs, 1)} ms (n=${xs.length})`;

/** Run fn over items with at most n in flight. */
async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]!);
    }),
  );
}

type School = { classId: string; teacher: string; students: string[]; future: string[] }[];
function school(): School {
  return JSON.parse(
    psql(`
    select coalesce(json_agg(json_build_object(
      'classId', c.id,
      'teacher', c.created_by,
      'students', (select json_agg(user_id order by user_id) from memberships where class_id = c.id and role <> 'TEACHER'),
      'future', (select json_agg(id order by due_on, id) from assignments
                 where class_id = c.id and due_on >= (now() at time zone 'Asia/Bangkok')::date))), '[]')
    from classes c where c.name like 'LT Class %';`),
  );
}

async function seed() {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const codes = new Set<string>();
  while (codes.size < CLASSES)
    codes.add(Array.from(randomBytes(6), (b) => alphabet[b % alphabet.length]).join(''));
  // One valid P-256 key for every fake device; the endpoints refuse connections, so sends fail fast.
  const ecdh = createECDH('prime256v1');
  const p256dh = b64(ecdh.generateKeys());
  const auth = b64(randomBytes(16));
  const t0 = Date.now();
  psql(`
    begin;
    insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
    select gen_random_uuid(), 'authenticated', 'authenticated', e, '{"provider":"google"}', jsonb_build_object('full_name', n)
    from (select format('lt.t%s@school.ac.th', lpad(i::text, 3, '0')) e, 'LT Teacher ' || i n from generate_series(1, ${CLASSES}) i
          union all
          select format('lt.s%s@school.ac.th', lpad(i::text, 5, '0')), 'LT Student ' || i from generate_series(1, ${CLASSES * PER}) i) u;
    set local session_replication_role = replica;  -- bulk rows skip the broadcast and sync triggers
    create temp table lt_c on commit drop as
      select row_number() over () n, gen_random_uuid() id, code from unnest(array['${[...codes].join("','")}']) code;
    insert into classes (id, name, code, created_by)
      select c.id, 'LT Class ' || c.n, c.code, p.id from lt_c c join profiles p on p.username = 'ltt' || lpad(c.n::text, 3, '0');
    insert into timetable_settings (class_id) select id from lt_c on conflict do nothing;
    insert into memberships (class_id, user_id, role)
      select c.id, p.id, 'TEACHER' from lt_c c join profiles p on p.username = 'ltt' || lpad(c.n::text, 3, '0');
    insert into memberships (class_id, user_id, role)
      select c.id, p.id, case when (i - 1) % ${PER} = 0 then 'STUDENT_MANAGER' else 'STUDENT' end::member_role
      from generate_series(1, ${CLASSES * PER}) i
      join lt_c c on c.n = (i - 1) / ${PER} + 1
      join profiles p on p.username = 'lts' || lpad(i::text, 5, '0');
    insert into subjects (class_id, name, color, sort_order)
      select c.id, 'Subject ' || k, 'blue', k from lt_c c, generate_series(0, 7) k;
    insert into assignments (class_id, subject_id, title, type, workload, due_on, created_by)
      select c.id, s.id, 'LT item ' || i, (array['HOMEWORK','TEST','QUIZ','PROJECT'])[i % 4 + 1]::item_type, 2,
             (now() at time zone 'Asia/Bangkok')::date - ${ITEMS - 20} + i, cl.created_by
      from lt_c c join classes cl on cl.id = c.id, generate_series(0, ${ITEMS - 1}) i
      join lateral (select id from subjects where class_id = c.id and sort_order = i % 8) s on true;
    insert into completions (assignment_id, user_id, class_id)
      select a.id, m.user_id, a.class_id from assignments a join memberships m using (class_id)
      where a.class_id in (select id from lt_c) and m.role <> 'TEACHER'
        and a.due_on < (now() at time zone 'Asia/Bangkok')::date and random() < 0.9;
    insert into assignment_stats (assignment_id, class_id, completion_count)
      select a.id, a.class_id, count(x.user_id) from assignments a left join completions x on x.assignment_id = a.id
      where a.class_id in (select id from lt_c) group by a.id;
    insert into notification_settings (user_id, enabled)
      select user_id, true from memberships where class_id in (select id from lt_c) and role <> 'TEACHER'
      on conflict (user_id) do update set enabled = true;
    insert into notification_rules (user_id, item_type, offset_min)
      select user_id, 'HOMEWORK', 60 from memberships where class_id in (select id from lt_c) and role <> 'TEACHER'
      on conflict do nothing;
    insert into push_subscriptions (user_id, endpoint, p256dh, auth)
      select user_id, 'https://127.0.0.1:1/lt/' || user_id, '${p256dh}', '${auth}'
      from memberships where class_id in (select id from lt_c) and role <> 'TEACHER';
    commit;
    analyze;`);
  console.log(
    psql(`select format('seeded in ${Date.now() - t0} ms: %s classes, %s members, %s items, %s completions',
    (select count(*) from classes where name like 'LT Class %'),
    (select count(*) from memberships m join classes c on c.id = m.class_id where c.name like 'LT Class %'),
    (select count(*) from assignments a join classes c on c.id = a.class_id where c.name like 'LT Class %'),
    (select count(*) from completions x join classes c on c.id = x.class_id where c.name like 'LT Class %'));`),
  );
}

function clean() {
  psql(`
    begin;
    set local session_replication_role = replica;
    create temp table lt_u on commit drop as select id from auth.users where email like 'lt.%@school.ac.th';
    create temp table lt_k on commit drop as select id from classes where name like 'LT Class %';
    delete from assignment_history where assignment_id in (select id from assignments where class_id in (select id from lt_k));
    do $$ declare r record; begin
      for r in select table_name t, column_name c from information_schema.columns
               where table_schema = 'public' and column_name in ('class_id', 'user_id')
                 and table_name in (select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE')
      loop
        execute format('delete from public.%I where %I in (select id from %s)', r.t, r.c,
                       case r.c when 'class_id' then 'lt_k' else 'lt_u' end);
      end loop;
    end $$;
    delete from classes where id in (select id from lt_k);
    delete from profiles where id in (select id from lt_u);
    delete from auth.users where id in (select id from lt_u);
    commit;`);
  console.log('cleaned');
}

/** One request the way the app makes it, plus the true row count (PostgREST caps at max_rows). */
async function get(token: string, path: string) {
  const t = Date.now();
  const res = await fetch(`${URL_}/rest/v1/${path}`, {
    headers: { apikey: KEY, Authorization: `Bearer ${token}`, Prefer: 'count=exact' },
  });
  const body = (await res.json()) as unknown[];
  if (!res.ok) throw new Error(`${path}: ${res.status} ${JSON.stringify(body)}`);
  const total = Number(res.headers.get('content-range')?.split('/')[1] ?? body.length);
  return { ms: Date.now() - t, rows: body.length, total };
}

const HUB = [
  'profiles?select=*',
  'classes?select=*',
  'subjects?select=*',
  'memberships?select=*',
  'assignments?select=*&deleted_at=is.null',
  'assignment_stats?select=*',
  'completions?select=*',
  'personal_overrides?select=*',
  'personal_tasks?select=*',
  'timetable_slots?select=*',
  'timetable_settings?select=*',
  'bell_periods?select=*',
  'co_teacher_requests?select=*',
];

async function open() {
  const s = school();
  const users = [...s.map((c) => c.teacher), ...s.flatMap((c) => c.students)];
  const loads: number[] = [];
  const cut = new Map<string, { n: number; worst: string }>();
  let failed = 0;
  const t0 = Date.now();
  await pool(users, env('CONCURRENCY', 300), async (u) => {
    const t = Date.now();
    try {
      const token = jwt(u);
      const res = await Promise.all(HUB.map((p) => get(token, p)));
      res.forEach((r, i) => {
        if (r.total <= r.rows) return;
        const k = HUB[i]!.split('?')[0]!;
        const c = cut.get(k) ?? { n: 0, worst: '' };
        cut.set(k, { n: c.n + 1, worst: c.worst || `${r.rows} of ${r.total}` });
      });
      loads.push(Date.now() - t);
    } catch (e) {
      if (!failed++) console.error(e);
    }
  });
  console.log(
    `${users.length} app opens in ${Date.now() - t0} ms, ${env('CONCURRENCY', 300)} at a time`,
  );
  console.log(`  full load (13 reads): ${summary(loads)}; failed ${failed}`);
  for (const [k, c] of cut) console.log(`  CUT OFF: ${k} for ${c.n} users (e.g. got ${c.worst})`);
}

async function realtime() {
  const s = school();
  const online = env('ONLINE', CLASSES * PER);
  const rate = env('RATE', 50);
  const seconds = env('SECONDS', 20);
  type Member = { id: string; classId: string; teacher: boolean };
  const members: Member[] = s
    .flatMap((c) => [
      { id: c.teacher, classId: c.classId, teacher: true },
      ...c.students.map((id) => ({ id, classId: c.classId, teacher: false })),
    ])
    .slice(0, online + CLASSES);

  const sent = new Map<string, number>(); // "assignment:user" -> send time
  const lastTick = new Map<string, number>(); // assignment -> latest send (counts don't say whose)
  const stats: number[] = [];
  const teacherLag: number[] = [];
  const ownLag: number[] = [];
  const joins: number[] = [];
  let joinFailed = 0;
  const clients: RealtimeClient[] = [];

  const t0 = Date.now();
  await pool(members, 200, async (m) => {
    const token = jwt(m.id);
    const client = new RealtimeClient(`${URL_}/realtime/v1`, {
      params: { apikey: KEY },
      accessToken: async () => token,
    });
    clients.push(client);
    await client.setAuth(token); // as the app does: private joins need the token first
    const topics = [
      `user:${m.id}`,
      `class:${m.classId}`,
      ...(m.teacher ? [`class:${m.classId}:teacher`] : []),
    ];
    await Promise.all(
      topics.map(
        (topic) =>
          new Promise<void>((done) => {
            const t = Date.now();
            const timer = setTimeout(() => {
              joinFailed++;
              done();
            }, 15_000);
            client
              .channel(topic, { config: { private: true } })
              .on('broadcast', { event: '*' }, ({ event, payload }) => {
                const key = `${payload.assignmentId ?? payload.assignment_id}:${payload.user_id ?? ''}`;
                if (event === 'STATS_UPDATED') {
                  const at = lastTick.get(payload.assignmentId);
                  if (at) stats.push(Date.now() - at);
                } else if (event === 'TASK_COMPLETED') {
                  const at = sent.get(key);
                  if (at) (topic.endsWith(':teacher') ? teacherLag : ownLag).push(Date.now() - at);
                }
              })
              .subscribe((status) => {
                if (status === 'SUBSCRIBED') {
                  clearTimeout(timer);
                  joins.push(Date.now() - t);
                  done();
                } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                  clearTimeout(timer);
                  joinFailed++;
                  done();
                }
              });
          }),
      ),
    );
  });
  console.log(
    `${members.length} people online (${joins.length + joinFailed} channels) in ${Date.now() - t0} ms`,
  );
  console.log(`  channel join: ${summary(joins)}; failed ${joinFailed}`);

  // A wave of check-offs: online students tick today's items, RATE per second.
  const onlineStudents = members.filter((m) => !m.teacher);
  const future = new Map(s.map((c) => [c.classId, c.future]));
  const writes: number[] = [];
  let writeFailed = 0;
  let expected = 0; // count updates due: every online member of the class hears each tick
  const onlineIn = new Map<string, number>();
  for (const m of members) onlineIn.set(m.classId, (onlineIn.get(m.classId) ?? 0) + 1);
  const total = rate * seconds;
  const t1 = Date.now();
  await Promise.all(
    Array.from(
      { length: total },
      (_, i) =>
        new Promise<void>((done) => {
          setTimeout(
            async () => {
              const m = onlineStudents[i % onlineStudents.length]!;
              const item = future.get(m.classId)![Math.floor(i / onlineStudents.length) % 20]!;
              sent.set(`${item}:${m.id}`, Date.now());
              lastTick.set(item, Date.now());
              const t = Date.now();
              const res = await fetch(`${URL_}/rest/v1/completions`, {
                method: 'POST',
                headers: {
                  apikey: KEY,
                  Authorization: `Bearer ${jwt(m.id)}`,
                  'Content-Type': 'application/json',
                  Prefer: 'resolution=ignore-duplicates',
                },
                body: JSON.stringify({ assignment_id: item, user_id: m.id, class_id: m.classId }),
              }).catch(() => null);
              if (res?.ok) {
                writes.push(Date.now() - t);
                expected += onlineIn.get(m.classId)!;
              } else if (!writeFailed++) console.error(res?.status, await res?.text());
              done();
            },
            (i / rate) * 1000,
          );
        }),
    ),
  );
  await new Promise((r) => setTimeout(r, 5000)); // let the last broadcasts land
  console.log(`${total} check-offs at ${rate}/s over ${Date.now() - t1 - 5000} ms`);
  console.log(`  write: ${summary(writes)}; failed ${writeFailed}`);
  console.log(
    `  teacher sees it: ${summary(teacherLag)} (${teacherLag.length} of ${writes.length} arrived)`,
  );
  console.log(
    `  student's other devices: ${summary(ownLag)} (${ownLag.length} of ${writes.length})`,
  );
  console.log(
    `  class count updates: ${summary(stats)} (${stats.length} of ${expected} deliveries)`,
  );
  console.log(
    `  messages delivered per second: ~${Math.round((expected + 2 * writes.length) / seconds)}`,
  );
  clients.forEach((c) => c.disconnect());

  // Put the ticked items back so the test can run again.
  psql(`begin; set local session_replication_role = replica;
    delete from completions x using assignments a, classes c where a.id = x.assignment_id and c.id = a.class_id
      and c.name like 'LT Class %' and a.due_on >= (now() at time zone 'Asia/Bangkok')::date; commit;`);
}

async function reminders() {
  // Everyone's daily summary is due now: the evening peak. Candidates come from the same function
  // the route calls; with APP set, the real route runs too (sends fail fast: fake endpoints).
  psql(`update notification_settings s set daily_summary_at = ((now() at time zone 'Asia/Bangkok') - interval '1 minute')::time
        from memberships m join classes c on c.id = m.class_id where m.user_id = s.user_id and c.name like 'LT Class %';
        delete from notification_log where dedupe_key like 'day:%' and user_id in (select id from auth.users where email like 'lt.%');`);
  const to = new Date();
  const t = Date.now();
  const n = psql(
    `select count(*) from reminder_candidates('${new Date(to.getTime() - 300_000).toISOString()}', '${to.toISOString()}')`,
  );
  console.log(`candidates: ${n} rows in ${Date.now() - t} ms (was every open item in 15 days)`);
  const app = process.env.APP;
  if (!app) return console.log('set APP=http://localhost:3150 CRON_SECRET=... to run the route');
  const t1 = Date.now();
  const res = await fetch(`${app}/api/cron/reminders`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
  });
  console.log(`route: ${res.status} ${await res.text()} in ${Date.now() - t1} ms`);
  console.log(
    `daily summaries logged: ${psql(`select count(*) from notification_log where dedupe_key like 'day:%'
    and user_id in (select id from auth.users where email like 'lt.%')`)} of ${CLASSES * PER}`,
  );
}

const phase = process.argv[2];
const run = { seed, open, realtime, reminders, clean }[phase ?? ''];
if (!run) throw new Error('phase: seed | open | realtime | reminders | clean');
await run();
process.exit(0);
