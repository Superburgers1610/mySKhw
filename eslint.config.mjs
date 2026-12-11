import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

// ── Import boundaries ──────────────────────────────────────────────────────
const noServer = { group: ['@/server', '@/server/*'], message: 'server/ is server-only.' };
const noComponents = {
  group: ['@/components', '@/components/*'],
  message: 'UI may not be imported here.',
};
const noStore = {
  group: ['@/store', '@/store/*'],
  message: 'store/ may not be imported here.',
};
const noLucide = {
  name: 'lucide-react',
  message: 'No Lucide. Use the custom icon set in @/components/icons.',
};
const noDbTypes = {
  group: ['@supabase/*', '@/types/database'],
  message: 'Components never see database rows.',
};

// Completion privacy: rosters are reachable only from components/teacher/.
const rosterSelectors = {
  name: '@/store/selectors',
  importNames: ['selectRoster', 'selectStudentSummaries', 'selectTeacherSlices'],
  message: 'Rosters are teacher-only. Import them only in src/components/teacher/.',
};

// Completion privacy: raw completion rows stay inside store/ and domain/{progress,roster}.ts.
const noCompletionsAccess = {
  selector: "MemberExpression[property.name='completions']",
  message:
    'Read completions only through store selectors: selectClassProgress / selectRoster.',
};

// Only lib/clock.ts reads the real clock.
const noRealClock = [
  {
    selector: "NewExpression[callee.name='Date'][arguments.length=0]",
    message: 'Take `now` as a parameter, or use now() from @/lib/clock.',
  },
  {
    selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
    message: 'Take `now` as a parameter, or use now() from @/lib/clock.',
  },
];

const browserGlobals = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'sessionStorage',
  'fetch',
  'location',
].map((name) => ({ name, message: 'domain/ is pure: no browser or Node globals.' }));

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    '.next/**',
    '.next-*/**', // the e2e, perf and review builds
    'out/**',
    'build/**',
    'next-env.d.ts',
    'playwright-report/**',
    'test-results/**',
    'demos/**', // local only, not part of the app
  ]),

  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      // Persistence goes through the store's persist middleware only (the theme script in layout.tsx only reads it).
      'no-restricted-globals': [
        'error',
        { name: 'localStorage', message: 'Use the store (persist middleware), not localStorage.' },
        {
          name: 'sessionStorage',
          message: 'Use the store (persist middleware), not sessionStorage.',
        },
      ],
    },
  },

  // Real clock: everywhere in src except lib/clock.ts; components additionally can't touch completions.
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/lib/clock.ts',
      'src/components/**',
      'src/app/**',
      'src/hooks/**',
      '**/*.test.{ts,tsx}',
    ],
    rules: { 'no-restricted-syntax': ['error', ...noRealClock] },
  },
  {
    files: [
      'src/components/**/*.tsx',
      'src/components/**/*.ts',
      'src/app/**/*.{ts,tsx}',
      'src/hooks/**/*.{ts,tsx}',
    ],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: { 'no-restricted-syntax': ['error', ...noRealClock, noCompletionsAccess] },
  },

  // domain/: pure TypeScript.
  {
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'react',
                'react-dom',
                'react/*',
                'next',
                'next/*',
                'next-intl',
                'next-intl/*',
                'zustand',
                'zustand/*',
                'motion',
                'motion/*',
                'lucide-react',
              ],
              message: 'domain/ is pure TypeScript.',
            },
            {
              group: ['@/*', '!@/domain', '!@/domain/*'],
              message: 'domain/ may import only domain/.',
            },
          ],
        },
      ],
      'no-restricted-globals': ['error', ...browserGlobals],
    },
  },

  {
    files: ['src/store/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { patterns: [noComponents, noServer] }] },
  },
  {
    files: ['src/store/index.ts', 'src/store/migrate.test.ts'],
    rules: { 'no-restricted-globals': 'off' }, // the persist middleware's storage
  },
  {
    files: ['src/services/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { patterns: [noComponents, noStore, noServer] }] },
  },
  {
    files: ['src/components/**/*.{ts,tsx}', 'src/app/**/*.{ts,tsx}', 'src/hooks/**/*.{ts,tsx}'],
    ignores: ['src/components/teacher/**', 'src/app/api/**', 'src/app/**/route.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: [rosterSelectors, noLucide], patterns: [noServer, noDbTypes] },
      ],
    },
  },
  {
    files: ['src/components/teacher/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { paths: [noLucide], patterns: [noServer, noDbTypes] }],
    },
  },
  {
    // Route handlers run on the server only (the API and /auth/callback).
    files: ['src/app/api/**/*.ts', 'src/app/**/route.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [noComponents, noStore] }] },
  },

  // No hard-coded UI text: everything goes through next-intl.
  {
    files: ['src/components/**/*.tsx', 'src/app/**/*.tsx'],
    ignores: ['**/*.test.tsx'],
    rules: {
      'react/jsx-no-literals': [
        'error',
        {
          noStrings: true,
          ignoreProps: true,
          // No em dash in UI copy.
          allowedStrings: ['·', '–', '×', '+', '%', '/', ':', '|'],
        },
      ],
    },
  },
]);
