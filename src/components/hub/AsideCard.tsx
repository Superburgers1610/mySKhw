import { useId, type ReactNode } from 'react';

/** A desktop right-column card: a 16px semibold title, rows split by hairlines. */
export function AsideCard({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="rounded-card border border-card-border bg-surface pb-1 shadow-card"
    >
      <h2 id={id} className="px-4 pt-3.5 pb-2.5 text-body font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}
