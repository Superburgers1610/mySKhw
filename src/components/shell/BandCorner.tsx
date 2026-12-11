'use client';

import { DEV_TOOLS, DevToolButton, ViewingAsChip } from '@/components/dev/DevTool';
import { useAppStore } from '@/store';

/**
 * The band title row's right side on pages without their own actions: "Viewing as … ×" while the
 * Role Simulator is on, then the Dev Tool wrench (dev builds). No wordmark here: it said what the
 * app icon already says and crowded the title.
 */
export function BandCorner() {
  const simulating = useAppStore(
    (s) => DEV_TOOLS && !!s.dev.roleOverride[s.ui.activeClassId ?? ''],
  );
  return (
    <>
      {simulating && <ViewingAsChip />}
      <DevToolButton />
    </>
  );
}
