// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { crossSite } from './origin';

vi.mock('server-only', () => ({}));
const post = (headers: Record<string, string>) =>
  new Request('https://myskhw.example/api/account/delete', {
    method: 'POST',
    headers: { host: 'myskhw.example', ...headers },
  });

describe('crossSite', () => {
  it('lets our own pages through', () => {
    expect(crossSite(post({ 'sec-fetch-site': 'same-origin' }))).toBeNull();
  });

  it('refuses other sites, our own subdomains included', () => {
    expect(crossSite(post({ 'sec-fetch-site': 'cross-site' }))?.status).toBe(403);
    expect(crossSite(post({ 'sec-fetch-site': 'same-site' }))?.status).toBe(403);
  });

  it('checks Origin against Host when the browser sends no Sec-Fetch-Site', () => {
    expect(crossSite(post({ origin: 'https://myskhw.example' }))).toBeNull();
    expect(crossSite(post({ origin: 'https://evil.example' }))?.status).toBe(403);
    expect(crossSite(post({ origin: 'null' }))?.status).toBe(403);
  });

  it('lets a client without either header through (no browser, so no ambient cookie)', () => {
    expect(crossSite(post({}))).toBeNull();
  });
});
