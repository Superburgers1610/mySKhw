import { unsubscribePush } from '../push';
import { createClient } from '../supabase';
import type { AuthService } from '.';

// Google Identity Services (developers.google.com/identity/gsi/web), loaded on first use: only
// sign-in and join show the button. Just the two calls used here.
declare const google: {
  accounts: {
    id: {
      initialize(config: {
        client_id: string;
        callback: (response: { credential: string }) => void;
        nonce: string;
      }): void;
      renderButton(el: HTMLElement, options: Record<string, string | number>): void;
    };
  };
};
let gsi: Promise<unknown> | undefined;
const loadGsi = () =>
  (gsi ??= new Promise((onload, onerror) =>
    document.head.append(
      Object.assign(document.createElement('script'), {
        src: 'https://accounts.google.com/gsi/client',
        onload,
        onerror,
      }),
    ),
  ));

/**
 * Google through Supabase Auth. The chooser shows every account (no `hd`: it takes one domain, and
 * students, staff and the support admin use three); the database trigger enforce_school_domain
 * refuses the rest. Google's own button (GOOGLE_ID_BUTTON) when the client ID is set; otherwise the redirect.
 */
export function createSupabaseAuth(): AuthService {
  const supabase = createClient();
  return {
    async signInWithGoogle(_picked, next) {
      const callback = new URL('/auth/callback', window.location.origin);
      if (next) callback.searchParams.set('next', next);
      await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: callback.toString(),
          queryParams: { prompt: 'select_account' },
        },
      });
      return new Promise(() => {}); // the page is leaving for Google
    },
    async renderGoogleButton(el, next, locale) {
      await loadGsi();
      // Google signs the nonce's hash into the ID token; Supabase checks it against the nonce.
      const nonce = crypto.randomUUID();
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce));
      google.accounts.id.initialize({
        client_id: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID!,
        nonce: Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join(''),
        callback: async ({ credential }) => {
          const { error } = await supabase.auth.signInWithIdToken({
            provider: 'google',
            token: credential,
            nonce,
          });
          // On to /login, as /auth/callback does: the school-domain trigger's refusal is a 500.
          const login = new URL('/login', window.location.origin);
          if (next) login.searchParams.set('next', next);
          if (error)
            login.searchParams.set('error', error.status === 500 ? 'wrongAccount' : 'failed');
          window.location.assign(login);
        },
      });
      google.accounts.id.renderButton(el, {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        locale,
        width: Math.min(400, el.clientWidth), // Google's limit
      });
    },
    async signOut() {
      await unsubscribePush(); // while still signed in: the row is theirs to delete
      await supabase.auth.signOut();
    },
  };
}
