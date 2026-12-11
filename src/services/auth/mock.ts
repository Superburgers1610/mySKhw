import type { AuthService } from '.';

/** A 700 ms "Google" round trip, then the picked account. */
const SIGN_IN_DELAY_MS = 700;

export function createMockAuth(): AuthService {
  return {
    async signInWithGoogle(picked) {
      await new Promise((r) => setTimeout(r, SIGN_IN_DELAY_MS));
      return picked!;
    },
    renderGoogleButton: async () => {},
    signOut: async () => {},
  };
}
