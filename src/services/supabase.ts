import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/types/database';

/** The real backend is on only with NEXT_PUBLIC_BACKEND=supabase; the mock is the default. */
export const USE_SUPABASE = process.env.NEXT_PUBLIC_BACKEND === 'supabase';

/** The browser Supabase client, shared by the services' real implementations. */
export const createClient = () =>
  createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
