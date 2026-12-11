import { DevTool } from '@/components/dev/DevTool';
import { IntlProvider } from '@/components/shell/IntlProvider';
import { RealtimeBridge } from '@/components/shell/RealtimeBridge';
import { Toaster } from '@/components/shell/Toaster';
import { MotionRoot } from '@/components/ui/MotionRoot';
import { Providers } from './providers';

/**
 * Every route except the front page: all messages on the client, the store, Framer Motion's
 * config, toasts, the Dev Tool and realtime. The front page stays out so its first paint never
 * waits for the app's JavaScript.
 * Nothing here reads the request, so the app's pages are static files; the sign-in pages read it
 * in (entry)/layout.tsx.
 */
export default function ShellLayout({ children }: { children: React.ReactNode }) {
  return (
    <IntlProvider>
      <Providers>
        <MotionRoot>
          {children}
          {/* Sign-in and onboarding toast too; the Dev Tool opens with Shift+D. */}
          <Toaster />
          <DevTool />
          <RealtimeBridge />
        </MotionRoot>
      </Providers>
    </IntlProvider>
  );
}
