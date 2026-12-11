import { describe, expect, it } from 'vitest';
import {
  emailDomain,
  isSchoolEmail,
  isStaffEmail,
  nameFromEmail,
  safeNext,
  validateCredentials,
} from './auth';

describe('auth rules', () => {
  it('accepts only the school domain', () => {
    expect(emailDomain(' Alex.K@School.ac.th ')).toBe('school.ac.th');
    expect(isSchoolEmail('alex.k@school.ac.th', 'school.ac.th')).toBe(true);
    expect(isSchoolEmail('alexk.2009@gmail.com', 'school.ac.th')).toBe(false);
    expect(isSchoolEmail('x@sub.school.ac.th', 'school.ac.th')).toBe(false);
    expect(isSchoolEmail('no-at-sign', 'school.ac.th')).toBe(false);
  });

  it('knows staff from the allowlist, case-insensitively', () => {
    expect(isStaffEmail('Wilai.S@school.ac.th', ['wilai.s@school.ac.th'])).toBe(true);
    expect(isStaffEmail('alex.k@school.ac.th', ['wilai.s@school.ac.th'])).toBe(false);
  });

  it('keeps ?next= inside the app', () => {
    expect(safeNext('/dashboard/class?x=1')).toBe('/dashboard/class?x=1');
    expect(safeNext('//evil.example')).toBeNull();
    expect(safeNext('https://evil.example')).toBeNull();
    expect(safeNext('/\\evil.example')).toBeNull();
    // Browsers drop tabs and newlines from URLs, so these would be //evil.example.
    expect(safeNext('/\t/evil.example')).toBeNull();
    expect(safeNext('/\n/evil.example')).toBeNull();
    expect(safeNext('/\t/[')).toBeNull();
    expect(safeNext('/dashboard?item=a1#notes')).toBe('/dashboard?item=a1#notes');
    expect(safeNext(null)).toBeNull();
  });

  it('derives a name from an address', () => {
    expect(nameFromEmail('nina.p@school.ac.th')).toBe('Nina P');
  });

  it('validates email and password', () => {
    expect(validateCredentials({ email: 'a@b.co', password: '12345678' })).toEqual([]);
    expect(validateCredentials({ email: 'nope', password: 'short', name: 'A' })).toEqual([
      'email',
      'password',
      'name',
    ]);
  });
});
