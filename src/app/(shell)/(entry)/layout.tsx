import { NextIntlClientProvider } from 'next-intl';

/**
 * Sign-in, join, onboarding and the legal pages: rendered per visit in the language the server
 * picks (src/i18n/request.ts), so they arrive complete and never flash the other language. The app
 * pages beside them stay static (see ../layout.tsx). They keep the school look whatever theme is
 * picked (`no-palette`); themes are for the app.
 */
export default function EntryLayout({ children }: { children: React.ReactNode }) {
  return (
    <NextIntlClientProvider>
      <div className="no-palette min-h-dvh bg-ground">{children}</div>
    </NextIntlClientProvider>
  );
}
