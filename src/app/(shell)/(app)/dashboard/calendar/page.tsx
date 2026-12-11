import { redirect } from 'next/navigation';

// Calendar lives in the Schedule's Month view; this URL redirects there.
export default function CalendarPage() {
  redirect('/dashboard/schedule');
}
