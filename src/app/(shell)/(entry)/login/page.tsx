import { Suspense } from 'react';
import { SignIn } from '@/components/auth/SignIn';

export default function LoginPage() {
  return (
    <Suspense>
      <SignIn />
    </Suspense>
  );
}
