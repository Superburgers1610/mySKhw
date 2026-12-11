/*
 * Motion FAQs Accordion, from Unlumen UI (https://ui.unlumen.com), registry item
 * @unlumen-ui/motion-faqs-accordion. Copyright (c) 2026 Léo Wicki. MIT License; the full notice is
 * in ./LICENSE.md and must stay with this file.
 *
 * Used for the front-page FAQ: native <details> (one open at a time), so it works without JavaScript.
 */

import type { ReactNode } from 'react';

export interface MotionAccordionItem {
  id: string;
  question: ReactNode;
  answer: ReactNode;
  open?: boolean;
}

export function MotionAccordion({ items, name }: { items: MotionAccordionItem[]; name: string }) {
  return (
    <div data-motion="faq" className="flex flex-col gap-3">
      {items.map((item) => (
        <details
          key={item.id}
          name={name}
          open={item.open}
          className="faq-card group rounded-card border border-card-border bg-surface shadow-card-sm open:border-accent-soft open:shadow-field-ring"
        >
          <summary className="flex min-h-15 cursor-pointer list-none items-center justify-between gap-4 rounded-card py-3 pr-2 pl-5 font-semibold [&::-webkit-details-marker]:hidden">
            {item.question}
            <span
              aria-hidden
              className="faq-icon flex size-11 shrink-0 items-center justify-center text-text-2 group-open:text-accent"
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M1 7h12" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
                <path
                  className="faq-plus"
                  d="M7 1v12"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </summary>
          <div data-answer className="faq-answer -mt-1 px-5 pb-5 text-body text-text-2">
            {item.answer}
          </div>
        </details>
      ))}
    </div>
  );
}
