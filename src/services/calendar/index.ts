// Google Calendar live sync. The real service sends the browser to Google's consent screen for the
// calendar.app.created scope and syncs server-side; the mock only waits like the real round trip.
import type { GoogleCalendarService, GoogleCalendarState } from '@/domain/types';
import { createClient, USE_SUPABASE } from '../supabase';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const mock: GoogleCalendarService = {
  connect: () => wait(1000), // "Connected as …" after 1 s
  disconnect: () => wait(400),
  resync: () => wait(800),
  updateOptions: () => wait(0),
  load: async () => undefined,
};

async function post(path: string, body?: unknown) {
  const res = await fetch(`/api/integrations/google/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  if (!res.ok) throw new Error(`${path} failed: ${res.status}`);
}

const real: GoogleCalendarService = {
  connect: async () => {
    // An API route that redirects to Google, so a full page load, not client navigation.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    location.href = '/api/integrations/google/start';
    await new Promise(() => {}); // the page is leaving
  },
  disconnect: (deleteCalendar) => post('disconnect', { deleteCalendar }),
  resync: () => post('resync'),
  async updateOptions(o) {
    const { error } = await createClient()
      .from('google_calendar_connections')
      .update({
        ...(o.includePersonal !== undefined && { include_personal: o.includePersonal }),
        ...(o.includeEvents !== undefined && { include_events: o.includeEvents }),
        ...(o.includeAnnouncements !== undefined && {
          include_announcements: o.includeAnnouncements,
        }),
        ...(o.keepCompleted !== undefined && { keep_completed: o.keepCompleted }),
        ...(o.useGoogleReminders !== undefined && { use_google_reminders: o.useGoogleReminders }),
        ...(o.includePlans !== undefined && { include_plans: o.includePlans }),
      })
      .not('user_id', 'is', null); // row-level security: the user's own row
    if (error) throw new Error(error.message);
  },
  async load() {
    const { data, error } = await createClient()
      .from('google_calendar_connections')
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const state: GoogleCalendarState = {
      status:
        data.status === 'disconnecting'
          ? 'disconnected'
          : (data.status as GoogleCalendarState['status']),
      email: data.google_email,
      ...(data.last_synced_at ? { lastSyncedAt: data.last_synced_at } : {}),
      ...(data.last_error ? { lastError: data.last_error } : {}),
      options: {
        includePersonal: data.include_personal,
        includeEvents: data.include_events,
        includeAnnouncements: data.include_announcements,
        keepCompleted: data.keep_completed,
        useGoogleReminders: data.use_google_reminders,
        includePlans: data.include_plans,
      },
    };
    return state;
  },
};

export const googleCalendar = USE_SUPABASE ? real : mock;
