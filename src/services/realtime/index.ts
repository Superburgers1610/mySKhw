// Realtime gateway. Every server-like mutation is an event emitted here and applied by
// store/applyEvent.ts; user actions and simulated peers take the same path.
import type { Channel, EventEnvelope, RealtimeEvent } from '@/domain/types';
import { USE_SUPABASE } from '../supabase';
import { createMockRealtime } from './mock';
import { createSupabaseRealtime } from './supabase';

export interface RealtimeService {
  subscribe(channel: Channel, handler: (e: EventEnvelope) => void): () => void;
  /** Rejects when the change didn't reach the server (the caller rolls back). */
  emit(event: RealtimeEvent, opts?: { origin?: 'local' | 'remote' }): Promise<void>;
  /** Real backend: how to catch up when a broadcast only says "reload" or after a disconnect. */
  onResync?(fn: () => void): void;
  /** Real backend: hold a network connection (teachers) or only deliver this client's own changes. */
  setLive?(on: boolean): void;
}

/** Dev Tool knobs on the mock: latency, online/offline, fail the next local change. */
export interface MockControls {
  configure(patch: Partial<{ latencyMs: number; online: boolean; failNext: boolean }>): void;
}

export const realtime: RealtimeService & MockControls = USE_SUPABASE
  ? createSupabaseRealtime()
  : createMockRealtime();
