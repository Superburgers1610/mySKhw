import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EventEnvelope, RealtimeEvent } from '@/domain/types';
import { createMockRealtime } from './mock';

const event: RealtimeEvent = { type: 'PERSONAL_TASK_DELETED', userId: 'me', taskId: 't1' };

describe('mock realtime Dev Tool controls', () => {
  afterEach(() => vi.useRealTimers());

  const setup = () => {
    const bus = createMockRealtime();
    const got: EventEnvelope[] = [];
    bus.subscribe('user:me', (e) => got.push(e));
    return { bus, got };
  };

  it('delivers after the latency', async () => {
    vi.useFakeTimers();
    const { bus, got } = setup();
    bus.configure({ latencyMs: 400 });
    const sent = bus.emit(event);
    expect(got).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(400);
    await sent;
    expect(got).toHaveLength(1);
  });

  it('queues local changes while offline and flushes them on reconnect', async () => {
    const { bus, got } = setup();
    bus.configure({ online: false });
    await bus.emit(event);
    await bus.emit(event, { origin: 'remote' }); // server pushes still arrive
    expect(got.map((e) => e.origin)).toEqual(['remote']);
    bus.configure({ online: true });
    expect(got.map((e) => e.origin)).toEqual(['remote', 'local']);
  });

  it('fails the next local change once, then works again', async () => {
    const { bus, got } = setup();
    bus.configure({ failNext: true });
    await expect(bus.emit(event)).rejects.toThrow();
    expect(got).toHaveLength(0);
    await bus.emit(event);
    expect(got).toHaveLength(1);
  });
});
