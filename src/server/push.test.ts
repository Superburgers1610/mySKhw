// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { isPushService } from './push';

vi.mock('server-only', () => ({}));

describe('isPushService', () => {
  it('sends only to the browsers’ push services', () => {
    expect(isPushService('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isPushService('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true);
    expect(isPushService('https://web.push.apple.com/QK3x')).toBe(true);
    expect(isPushService('https://wns2-par02p.notify.windows.com/w/?token=abc')).toBe(true);
    expect(isPushService('http://fcm.googleapis.com/fcm/send/abc')).toBe(false);
    expect(isPushService('https://fcm.googleapis.com.evil.example/x')).toBe(false);
    expect(isPushService('https://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isPushService('not a url')).toBe(false);
  });
});
