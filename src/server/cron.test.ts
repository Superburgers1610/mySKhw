// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isCron } from './cron';

vi.mock('server-only', () => ({}));
const call = (auth?: string) =>
  new Request('http://x/api/cron/reminders', auth ? { headers: { authorization: auth } } : {});

describe('isCron', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('accepts only the exact secret', () => {
    vi.stubEnv('CRON_SECRET', 'a-long-enough-secret');
    expect(isCron(call('Bearer a-long-enough-secret'))).toBe(true);
    expect(isCron(call('Bearer a-long-enough-secreX'))).toBe(false);
    expect(isCron(call())).toBe(false);
  });

  it('refuses everything when the secret is missing or short', () => {
    vi.stubEnv('CRON_SECRET', '');
    expect(isCron(call('Bearer undefined'))).toBe(false);
    expect(isCron(call('Bearer '))).toBe(false);
    vi.stubEnv('CRON_SECRET', 'short');
    expect(isCron(call('Bearer short'))).toBe(false);
  });
});
