import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, it } from 'vitest';
import en from '../../../messages/en.json';
import th from '../../../messages/th.json';
import { DateInput } from './DateInput';

it.each([
  ['en', en, /^25 Sep \d{4}$/],
  ['th', th, /^25 ก\.ย\. \d{4}$/],
] as const)('shows the date day first in %s and keeps the ISO value', (locale, messages, text) => {
  const { container } = render(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Bangkok">
      <DateInput value="2026-09-25" onChange={() => {}} />
    </NextIntlClientProvider>,
  );
  // The year follows the user's year setting, so only the order is checked.
  expect(container.textContent).toMatch(text);
  expect(container.querySelector('input')!.value).toBe('2026-09-25');
});
