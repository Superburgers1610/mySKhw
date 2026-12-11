import { Suspense } from 'react';
import { Onboarding } from '@/components/auth/Onboarding';

export default function OnboardingPage() {
  return (
    <Suspense>
      <Onboarding />
    </Suspense>
  );
}
