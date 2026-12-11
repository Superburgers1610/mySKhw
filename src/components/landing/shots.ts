// Real app screenshots from `npm run landing:shots`, one per language. Most also have a dark
// version (SHOTS_DARK).
import type { StaticImageData } from 'next/image';
import hubPhoneEn from '../../../public/landing/hub-phone-en.webp';
import hubPhoneTh from '../../../public/landing/hub-phone-th.webp';
import hubPhoneDarkEn from '../../../public/landing/hub-phone-dark-en.webp';
import hubPhoneDarkTh from '../../../public/landing/hub-phone-dark-th.webp';
import hubDesktopEn from '../../../public/landing/hub-desktop-en.webp';
import hubDesktopTh from '../../../public/landing/hub-desktop-th.webp';
import bandEn from '../../../public/landing/band-en.webp';
import bandTh from '../../../public/landing/band-th.webp';
import bandPhoneEn from '../../../public/landing/band-phone-en.webp';
import bandPhoneTh from '../../../public/landing/band-phone-th.webp';
import formEn from '../../../public/landing/form-en.webp';
import formTh from '../../../public/landing/form-th.webp';
import teacherPhoneEn from '../../../public/landing/teacher-phone-en.webp';
import teacherPhoneTh from '../../../public/landing/teacher-phone-th.webp';
import teacherDesktopEn from '../../../public/landing/teacher-desktop-en.webp';
import teacherDesktopTh from '../../../public/landing/teacher-desktop-th.webp';
import calendarEn from '../../../public/landing/calendar-en.webp';
import calendarTh from '../../../public/landing/calendar-th.webp';
import stepHubEn from '../../../public/landing/step-hub-en.webp';
import stepHubTh from '../../../public/landing/step-hub-th.webp';
import stepDoneEn from '../../../public/landing/step-done-en.webp';
import stepDoneTh from '../../../public/landing/step-done-th.webp';
import hubDesktopDarkEn from '../../../public/landing/hub-desktop-dark-en.webp';
import hubDesktopDarkTh from '../../../public/landing/hub-desktop-dark-th.webp';
import formDarkEn from '../../../public/landing/form-dark-en.webp';
import formDarkTh from '../../../public/landing/form-dark-th.webp';
import stepHubDarkEn from '../../../public/landing/step-hub-dark-en.webp';
import stepHubDarkTh from '../../../public/landing/step-hub-dark-th.webp';
import stepDoneDarkEn from '../../../public/landing/step-done-dark-en.webp';
import stepDoneDarkTh from '../../../public/landing/step-done-dark-th.webp';
import teacherPhoneDarkEn from '../../../public/landing/teacher-phone-dark-en.webp';
import teacherPhoneDarkTh from '../../../public/landing/teacher-phone-dark-th.webp';
import teacherDesktopDarkEn from '../../../public/landing/teacher-desktop-dark-en.webp';
import teacherDesktopDarkTh from '../../../public/landing/teacher-desktop-dark-th.webp';
import calendarDarkEn from '../../../public/landing/calendar-dark-en.webp';
import calendarDarkTh from '../../../public/landing/calendar-dark-th.webp';

export const SHOTS = {
  hubPhone: { en: hubPhoneEn, th: hubPhoneTh },
  hubPhoneDark: { en: hubPhoneDarkEn, th: hubPhoneDarkTh },
  hubDesktop: { en: hubDesktopEn, th: hubDesktopTh },
  band: { en: bandEn, th: bandTh },
  bandPhone: { en: bandPhoneEn, th: bandPhoneTh },
  form: { en: formEn, th: formTh },
  teacherPhone: { en: teacherPhoneEn, th: teacherPhoneTh },
  teacherDesktop: { en: teacherDesktopEn, th: teacherDesktopTh },
  calendar: { en: calendarEn, th: calendarTh },
  stepHub: { en: stepHubEn, th: stepHubTh },
  stepDone: { en: stepDoneEn, th: stepDoneTh },
} satisfies Record<string, Record<'en' | 'th', StaticImageData>>;

export type ShotName = keyof typeof SHOTS;

export const SHOTS_DARK: Partial<Record<ShotName, Record<'en' | 'th', StaticImageData>>> = {
  hubPhone: SHOTS.hubPhoneDark,
  hubDesktop: { en: hubDesktopDarkEn, th: hubDesktopDarkTh },
  form: { en: formDarkEn, th: formDarkTh },
  stepHub: { en: stepHubDarkEn, th: stepHubDarkTh },
  stepDone: { en: stepDoneDarkEn, th: stepDoneDarkTh },
  teacherPhone: { en: teacherPhoneDarkEn, th: teacherPhoneDarkTh },
  teacherDesktop: { en: teacherDesktopDarkEn, th: teacherDesktopDarkTh },
  calendar: { en: calendarDarkEn, th: calendarDarkTh },
};
