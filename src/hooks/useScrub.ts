import { useRef, useState, type PointerEvent } from 'react';

/**
 * Press, drag and release across a row of equal cells: `preview` is the cell under the pointer while
 * pressed, and release commits it (a tap commits its cell). Vertical scroll cancels the press (pan-y).
 * Cell onClick only handles keyboard and screen-reader activation (`detail === 0`).
 */
export function useScrub(count: number, onCommit: (index: number) => void) {
  const [preview, setPreview] = useState<number | null>(null);
  const st = useRef<{ id: number | null; rect: DOMRect | null; at: number | null }>({
    id: null,
    rect: null,
    at: null,
  });
  const show = (at: number | null) => {
    st.current.at = at;
    setPreview(at);
  };
  const cellAt = (x: number) => {
    const r = st.current.rect;
    if (!r?.width) return null;
    return Math.min(count - 1, Math.max(0, Math.floor(((x - r.left) / r.width) * count)));
  };
  const end = (e: PointerEvent<HTMLElement>, commit: boolean) => {
    if (e.pointerId !== st.current.id) return;
    const at = st.current.at;
    st.current.id = null;
    show(null);
    if (commit && at !== null) onCommit(at);
  };
  return {
    preview,
    rowProps: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.button !== 0 || st.current.id !== null) return;
        st.current.id = e.pointerId;
        st.current.rect = e.currentTarget.getBoundingClientRect();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
        show(cellAt(e.clientX));
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        if (e.pointerId === st.current.id) show(cellAt(e.clientX));
      },
      onPointerUp: (e: PointerEvent<HTMLElement>) => end(e, true),
      onPointerCancel: (e: PointerEvent<HTMLElement>) => end(e, false),
      onLostPointerCapture: (e: PointerEvent<HTMLElement>) => end(e, false),
      style: { touchAction: 'pan-y' } as const,
    },
  };
}
