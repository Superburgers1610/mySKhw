import { channelsFor } from '@/domain/realtime';
import type { Channel, EventEnvelope, RealtimeEvent } from '@/domain/types';
import { now } from '@/lib/clock';
import { newId } from '@/lib/id';
import type { MockControls, RealtimeService } from '.';

type Handler = (e: EventEnvelope) => void;

/**
 * In-memory bus on the real channel routing, so students never receive other people's completions.
 * The Dev Tool adds latency, an offline queue, and "fail next action" for the user's own changes.
 * No cross-tab sync: add BroadcastChannel if two-tab demos matter.
 */
export function createMockRealtime(): RealtimeService & MockControls {
  const handlers = new Map<Channel, Set<Handler>>();
  const config = { latencyMs: 0, online: true, failNext: false };
  let queue: RealtimeEvent[] = [];

  const deliver = (event: RealtimeEvent, origin: 'local' | 'remote') => {
    const sentAt = now().toISOString();
    for (const channel of channelsFor(event)) {
      const envelope: EventEnvelope = { id: newId(), channel, event, origin, sentAt };
      handlers.get(channel)?.forEach((h) => h(envelope));
    }
  };

  return {
    subscribe(channel, handler) {
      let set = handlers.get(channel);
      if (!set) handlers.set(channel, (set = new Set()));
      set.add(handler);
      return () => set.delete(handler);
    },
    async emit(event, { origin = 'local' } = {}) {
      if (origin === 'local') {
        if (!config.online) {
          queue.push(event);
          return;
        }
        if (config.failNext) {
          config.failNext = false;
          throw new Error('Simulated failure (Dev Tool)');
        }
      }
      if (config.latencyMs > 0) await new Promise((r) => setTimeout(r, config.latencyMs));
      deliver(event, origin);
    },
    configure(patch) {
      Object.assign(config, patch);
      if (patch.online && queue.length) {
        const pending = queue;
        queue = [];
        pending.forEach((e) => deliver(e, 'local'));
      }
    },
  };
}
