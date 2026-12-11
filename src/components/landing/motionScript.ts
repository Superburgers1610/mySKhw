// Front-page motion. Loaded with import() by <LandingMotion> on `/` only, so GSAP never reaches
// another route's bundle. Every effect plays once as its section scrolls in. The page is complete
// without this file: every hidden start state is set here, at start-up, and only for elements still
// below the fold, so nothing already on screen blinks out. The hero entrance is CSS in globals.css
// and starts at first paint, so the LCP headline never waits for this chunk.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { dur } from '@/lib/motion';

gsap.registerPlugin(ScrollTrigger);

const OUT = 'power3.out';
const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  root.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  Array.from(root.querySelectorAll<T>(sel));

/** Below the fold right now: only these get a hidden start state. */
const below = (el: Element) => el.getBoundingClientRect().top > window.innerHeight;

/** Plays `from` once when `el` scrolls in. */
function reveal(
  el: Element | null | undefined,
  from: gsap.TweenVars,
  opts: { trigger?: Element; delay?: number } = {},
) {
  if (!el || !below(opts.trigger ?? el)) return;
  gsap.from(el, {
    ...from,
    duration: from.duration ?? 0.7,
    ease: from.ease ?? OUT,
    delay: opts.delay,
    scrollTrigger: { trigger: opts.trigger ?? el, start: 'top 85%', once: true },
  });
}

export function start({ reduced }: { reduced: boolean }): () => void {
  const cleanups: (() => void)[] = [faq()];
  if (reduced) return () => cleanups.forEach((c) => c());

  const ctx = gsap.context(() => {
    proof();
    steps();
    heavy();
    teachers();
    rows();
    cta();
  });
  cleanups.push(() => ctx.revert());
  // Lenis (smooth scrolling) is left out: it put two nav anchors 22px off where native scrolling
  // puts them.
  return () => cleanups.forEach((c) => c());
}

/** The proof card rises; real stat numbers count up once. */
function proof() {
  const card = $('[data-motion="proof"]');
  reveal(card, { y: 40, opacity: 0 });
  if (!card || !below(card)) return;
  for (const dd of $$('[data-count]', card)) {
    const target = Number(dd.dataset.count);
    const n = { v: 0 };
    const fmt = new Intl.NumberFormat(document.documentElement.lang);
    gsap.to(n, {
      v: target,
      duration: 1.2,
      ease: 'power2.out',
      scrollTrigger: { trigger: card, start: 'top 85%', once: true },
      onUpdate: () => {
        dd.textContent = fmt.format(Math.round(n.v));
      },
    });
  }
}

/** The step cards rise in as they reach the viewport, 100 ms apart when they share a row. */
function steps() {
  const row = window.matchMedia('(min-width: 1024px)').matches;
  $$('[data-motion="steps"] > li').forEach((card, i) =>
    reveal(card, { y: 32, opacity: 0, duration: 0.7 }, { delay: row ? i * 0.1 : 0 }),
  );
}

/**
 * The band screenshot wipes in left to right (clip-path, 0.8 s); then Friday's amber ring glows in
 * once.
 */
function heavy() {
  const box = $('[data-motion="bars-grow"]');
  if (!box || !below(box)) return;
  const tl = gsap.timeline({ scrollTrigger: { trigger: box, start: 'top 80%', once: true } });
  tl.fromTo(
    $$('img', box),
    { clipPath: 'inset(0 100% 0 0)' },
    { clipPath: 'inset(0 0% 0 0)', duration: 0.8, ease: 'power2.inOut' },
  );
  tl.fromTo(
    $$('[data-ring]', box),
    { opacity: 0, scale: 1.08 },
    { opacity: 1, scale: 1, duration: 0.5, ease: OUT },
  );
}

/** The final button's light sweeps once as it scrolls in (.shine-play, globals.css). */
function cta() {
  const button = $('[data-motion="cta"]');
  if (!button || !below(button)) return;
  ScrollTrigger.create({
    trigger: button,
    start: 'top 85%',
    once: true,
    onEnter: () => button.classList.add('shine-play'),
  });
}

/** The teacher screenshot rises 60px and scales .98 → 1; the points fade up, staggered. */
function teachers() {
  reveal($('[data-motion="teacher-shot"]'), { y: 60, scale: 0.98, opacity: 0, duration: 0.9 });
  const points = $$('[data-motion="teacher-points"] > li');
  if (points[0] && below(points[0])) {
    gsap.from(points, {
      y: 24,
      opacity: 0,
      duration: 0.6,
      ease: OUT,
      stagger: 0.12,
      scrollTrigger: { trigger: points[0], start: 'top 85%', once: true },
    });
  }
}

/** Each "Fits your day" tile rises in, 80 ms apart; the notification drops in from the top. */
function rows() {
  $$('[data-motion="rows-slide"] > article').forEach((row, i) =>
    reveal(row, { y: 32, opacity: 0, duration: 0.6 }, { delay: i * 0.08 }),
  );
  const note = $('[data-motion="notification"]');
  reveal(note, { y: -24, opacity: 0, duration: 0.6, ease: 'back.out(1.6)' }, { delay: 0.35 });
}

/**
 * <details> opens with a height animation. Modern browsers do it in CSS (interpolate-size +
 * ::details-content, globals.css); elsewhere this fallback animates the answer's height on open.
 */
function faq() {
  const supported =
    CSS.supports('interpolate-size', 'allow-keywords') &&
    CSS.supports('selector(::details-content)');
  if (supported) return () => {};
  const onToggle = (e: Event) => {
    const d = e.target as HTMLDetailsElement;
    const body = d.querySelector<HTMLElement>('[data-answer]');
    if (!d.open || !body || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    body.animate(
      [
        { height: '0px', opacity: 0 },
        { height: `${body.scrollHeight}px`, opacity: 1 },
      ],
      {
        duration: dur.base * 1000,
        easing: 'cubic-bezier(.2,.8,.2,1)',
      },
    );
  };
  const root = $('[data-motion="faq"]');
  root?.addEventListener('toggle', onToggle, true);
  return () => root?.removeEventListener('toggle', onToggle, true);
}
