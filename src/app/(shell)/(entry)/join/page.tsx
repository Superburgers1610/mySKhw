import { Suspense } from 'react';
import { JoinRoute } from '@/components/auth/Join';

export default function JoinPage() {
  return (
    <Suspense>
      <JoinRoute />
    </Suspense>
  );
}
