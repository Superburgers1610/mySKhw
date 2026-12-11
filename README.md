# mySKhw

A mobile-first web app (PWA) where students run their class's homework board. Class reps post work, everyone checks it off and sees anonymous progress ("12 of 28 done"), and teachers get a private overview. English and Thai. Built for one school: Google school accounts only.

This is the code behind [myskhw.com](https://myskhw.com), published so anyone can check how it handles their data. It's updated with each release.

**Stack:** Next.js 16 · React 19 · TypeScript · Tailwind CSS v4 · Zustand · next-intl · Supabase (Postgres, RLS, Realtime, pg_cron) · Vercel · Vitest · Playwright.

## Your data

- **Classmates never see who finished what, or when.** Students see counts only ("12 of 28 done"); only a class's teachers see its roster. The database enforces it with row-level security (`supabase/migrations/`), and `supabase/tests/privacy.test.sql` tests it.
- **School admins** see who is in which class and their role, never who finished what.
- **What's collected and why:** the privacy policy and terms, in `src/content/legal/`.
- Found a hole? See [SECURITY.md](SECURITY.md).

## Run it

Needs Node 24+.

```bash
npm ci
cp .env.example .env.local   # NEXT_PUBLIC_BACKEND=mock runs the demo, no backend needed
npm run dev                  # http://localhost:3000
```

The mock backend has demo accounts and a Dev Tool (wrench icon) to switch roles and simulate classmates. `NEXT_PUBLIC_BACKEND=supabase` uses the real backend (see `.env.example` for its variables).

## Checks

| Command                                           | What                                                                                        |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `npm run typecheck` · `npm run lint` · `npm test` | types, lint (incl. privacy and import rules), unit tests                                    |
| `npm run test:e2e`                                | Playwright, phone + desktop, English + Thai (first time: `npx playwright install chromium`) |
| `npm run i18n:check` · `npm run contrast:check`   | en/th key parity · WCAG AA colors                                                           |
| `npx supabase start` then `npm run db:test`       | database privacy and permission tests (needs Docker)                                        |

## Run your own copy

1. **Supabase:** create a project, then `npx supabase link` and `npx supabase db push` to apply `supabase/migrations/`. Apply new migrations **before** deploying app code that uses them.
2. **Google sign-in:** turn on the Google provider in Supabase (Authentication → Sign In / Providers), with your site in its Authorized JavaScript origins and `https://<your site>/auth/callback` in Supabase's Redirect URLs.
3. **Host** (e.g. Vercel): set the variables in `.env.example`, with `NEXT_PUBLIC_BACKEND=supabase`, `NEXT_PUBLIC_DEV_TOOLS=false`, your school's domains in `NEXT_PUBLIC_SCHOOL_DOMAIN` and your URL in `NEXT_PUBLIC_APP_URL`.
4. **Your first admin**, in Supabase's SQL editor (any Google account; admins can sign in from outside the school's domains):
   ```sql
   insert into public.school_admins (email, added_by) values ('you@example.com', 'setup');
   ```
   Then sign in and open `/admin` to set the school's sign-in domains, staff and classes.
5. **Background jobs:** pg_cron calls `/api/cron/reminders` and `/api/cron/calendar-sync` once two Vault secrets exist (SQL editor):
   ```sql
   select vault.create_secret('https://<your site>/api/cron/reminders', 'reminders_url');
   select vault.create_secret('<the CRON_SECRET you set on the host>', 'cron_secret');
   ```
   If the site moves, update `reminders_url` before the old address redirects: the database doesn't follow redirects, so reminders and calendar sync would stop silently.
6. Check `/api/health`, sign in, and send a test reminder (Settings → Notifications).

## License

The code is under the [MIT License](LICENSE), except:

- `src/components/motion/vendor/`: started from React Bits (MIT + Commons Clause) and Unlumen UI (MIT) components; their notices are in that folder's `LICENSE.md`.
- GSAP, a dependency used on the front page, has [its own license](https://gsap.com/standard-license).
- **The mySKhw name and logo** (`public/icons/`, `src/components/shell/Wordmark.tsx`) are not licensed for reuse. A copy you run yourself needs its own name and logo.
