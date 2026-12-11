// Auth. The real service signs in with Google's own button (school accounts only, checked again
// server-side); the mock resolves with the account picked in the mock chooser.
import { USE_SUPABASE } from '../supabase';
import { createMockAuth } from './mock';
import { createSupabaseAuth } from './supabase';

export interface GoogleProfile {
  email: string;
  name: string;
}

export interface AuthService {
  /**
   * Mock: resolves with the account picked in the mock chooser. Real: leaves for Google and comes
   * back through /auth/callback, so the promise never resolves.
   */
  signInWithGoogle(picked: GoogleProfile | null, next: string | null): Promise<GoogleProfile>;
  /**
   * Real, with GOOGLE_ID_BUTTON: draws Google's own button (Google Identity Services) into `el`.
   * Google's chooser then runs on this site, so it names the app instead of the Supabase project.
   * The ID token goes straight to Supabase, then on to /login as from /auth/callback.
   */
  renderGoogleButton(el: HTMLElement, next: string | null, locale: string): Promise<void>;
  signOut(): Promise<void>;
}

/** Google's button over our redirect: needs the client ID (without it, the redirect still works). */
export const GOOGLE_ID_BUTTON = USE_SUPABASE && !!process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

export const auth: AuthService = USE_SUPABASE ? createSupabaseAuth() : createMockAuth();
