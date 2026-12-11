// Terms of use and Privacy policy text, per language (rendered by components/legal/LegalPage).
// Fill in every [BRACKETED] blank in the four files, in both languages.
import privacyEn from './privacy.en';
import privacyTh from './privacy.th';
import termsEn from './terms.en';
import termsTh from './terms.th';

export const LEGAL = {
  terms: { en: termsEn, th: termsTh },
  privacy: { en: privacyEn, th: privacyTh },
} as const;
