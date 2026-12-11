// @vitest-environment node
import { expect, it, vi } from 'vitest';

// A signed-out browser: no session, and any table read would be refused.
const from = vi.fn(() => {
  throw new Error('permission denied for table sync_versions');
});
vi.mock('../supabase', () => ({
  createClient: () => ({ auth: { getSession: async () => ({ data: { session: null } }) }, from }),
  USE_SUPABASE: true,
}));
const data = await import('.');

it('signed out: no change stamps and no request (the sign-in page said "Couldn\'t update")', async () => {
  expect(await data.syncVersions()).toBe('');
  expect(from).not.toHaveBeenCalled();
});
