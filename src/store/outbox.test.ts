// Offline changes with the real backend: kept on the device, sent in order when back online.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({
  up: false,
  sent: [] as string[],
  events: [] as Record<string, unknown>[],
  signedIn: null as string | null, // what data.sessionUserId() answers
  snapshot: null as Promise<unknown> | null, // what loadSnapshot() waits for (null: no session)
}));
vi.mock('@/services/supabase', () => ({ USE_SUPABASE: true, createClient: () => ({}) }));
vi.mock('@/services/auth', () => ({ auth: { signOut: async () => {} } }));
vi.mock('@/services/realtime', () => ({
  realtime: {
    subscribe: () => () => {},
    configure() {},
    async emit(e: { type: string }) {
      if (!net.up) throw new Error('TypeError: Failed to fetch');
      net.sent.push(e.type);
      net.events.push(e);
    },
  },
}));
vi.mock('@/services/data', () => ({
  syncVersions: async () => 'v1',
  loadSnapshot: async () => net.snapshot ?? null,
  loadStats: async () => ({}),
  sessionUserId: async () => net.signedIn,
  calendarLink: async () => ({ token: '', ics: null }),
}));

const { refreshFromServer, useAppStore } = await import('./index');
const { createSeed, DEMO_USER_ID } = await import('./seed');
const { MAIN_CLASS_ID } = await import('./demo');
const { useToasts } = await import('./toasts');

const mine = (id: string) =>
  Object.values(useAppStore.getState().completions).some(
    (c) => c.assignmentId === id && c.userId === DEMO_USER_ID,
  );

describe('the outbox (real backend, offline)', () => {
  beforeEach(() => {
    net.up = false;
    net.sent = [];
    net.events = [];
    net.signedIn = null;
    net.snapshot = null;
    // The real backend starts with no rows, so the test brings the demo's as the loaded data.
    useAppStore.setState({
      ...createSeed(new Date()),
      session: { userId: DEMO_USER_ID, provider: 'google' },
      outbox: [],
      sync: { userId: DEMO_USER_ID, versions: 'v1', at: Date.now() },
    });
    useToasts.setState({ toasts: [] });
  });

  it('keeps a check-off made offline, then sends it in order', async () => {
    useAppStore.getState().toggleComplete('a-lab-report');
    useAppStore.getState().toggleComplete('a-lab-report'); // and back
    useAppStore.getState().toggleComplete('a-lab-report'); // and done again
    await vi.waitFor(() => expect(useAppStore.getState().outbox).toHaveLength(3));
    expect(mine('a-lab-report')).toBe(true); // not rolled back
    expect(useToasts.getState().toasts).toEqual([]); // no "Couldn't save"

    await refreshFromServer(); // still offline: nothing lost
    expect(useAppStore.getState().outbox).toHaveLength(3);

    net.up = true;
    await refreshFromServer();
    expect(net.sent).toEqual(['TASK_COMPLETED', 'TASK_UNCOMPLETED', 'TASK_COMPLETED']);
    expect(useAppStore.getState().outbox).toEqual([]);
    expect(mine('a-lab-report')).toBe(true);
  });

  it('queues a new change behind a waiting one even when the network is back', async () => {
    useAppStore.getState().toggleComplete('a-lab-report'); // offline: waits
    await vi.waitFor(() => expect(useAppStore.getState().outbox).toHaveLength(1));
    net.up = true;
    useAppStore.getState().toggleComplete('a-lab-report'); // the un-check
    expect(net.sent).toEqual([]); // not emitted directly
    expect(mine('a-lab-report')).toBe(false); // but applied locally
    expect(useAppStore.getState().outbox).toHaveLength(2);
    await vi.waitFor(() => expect(useAppStore.getState().outbox).toEqual([]));
    expect(net.sent).toEqual(['TASK_COMPLETED', 'TASK_UNCOMPLETED']);
  });

  it('drops the queue instead of sending it when another user is signed in', async () => {
    useAppStore.getState().toggleComplete('a-lab-report');
    await vi.waitFor(() => expect(useAppStore.getState().outbox).toHaveLength(1));
    net.up = true;
    net.signedIn = 'someone-else';
    await refreshFromServer();
    expect(useAppStore.getState().outbox).toEqual([]);
    expect(net.sent).toEqual([]);
  });

  it('sends the queue when the saved session is the same user, or unknown', async () => {
    for (const signedIn of [DEMO_USER_ID, null]) {
      net.sent = [];
      useAppStore.setState({ outbox: [] });
      net.up = false;
      useAppStore.getState().toggleComplete('a-lab-report');
      await vi.waitFor(() => expect(useAppStore.getState().outbox).toHaveLength(1));
      net.up = true;
      net.signedIn = signedIn;
      await refreshFromServer();
      expect(net.sent).toHaveLength(1);
      expect(useAppStore.getState().outbox).toEqual([]);
    }
  });

  it('puts reassignTo on SUBJECTS_UPDATED only when the caller gave one', () => {
    net.up = true;
    const s = () => useAppStore.getState();
    s().setRoleOverride(MAIN_CLASS_ID, 'STUDENT_MANAGER');
    const all = Object.values(s().subjects).filter((x) => x.classId === MAIN_CLASS_ID);
    const rest = all.filter((x) => x.id !== 's-chem');
    expect(s().saveSubjects(MAIN_CLASS_ID, rest, 's-bio')).not.toBeNull();
    expect(s().saveSubjects(MAIN_CLASS_ID, all)).not.toBeNull();
    return vi.waitFor(() => {
      const updates = net.events.filter((e) => e.type === 'SUBJECTS_UPDATED');
      expect(updates).toHaveLength(2);
      expect(updates[0]).toMatchObject({ reassignTo: 's-bio' });
      expect(updates[1]).not.toHaveProperty('reassignTo');
    });
  });

  it('does not adopt a snapshot that arrives after sign-out', async () => {
    let resolve!: (v: unknown) => void;
    net.snapshot = new Promise((r) => (resolve = r));
    useAppStore.setState({ sync: { userId: null, versions: '', at: 0 } }); // forces a full load
    const loading = refreshFromServer();
    await Promise.resolve(); // let it reach loadSnapshot
    useAppStore.getState().signOut();
    resolve({
      ...createSeed(new Date()),
      userId: DEMO_USER_ID,
      isStaff: false,
      isAdmin: false,
      timetable: {},
      timetableSettings: {},
      bellSchedule: [],
      coTeacherRequests: {},
      planBlocks: {},
    });
    await loading;
    expect(useAppStore.getState().session.userId).toBeNull();
    expect(useAppStore.getState().classes).toEqual({});
  });
});
