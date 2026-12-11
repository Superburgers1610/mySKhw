// Small celebration effects for a few big moments only. Burst and confetti sit in one fixed layer
// over the page, placed from the source element's box so a card's overflow never clips them.
// Reduced motion: nothing plays. Animates transform and opacity only (Web Animations API).

const reduced = () =>
  typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let layer: HTMLDivElement | null = null;
function fxLayer(): HTMLDivElement {
  if (!layer?.isConnected) {
    layer = document.createElement('div');
    layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText =
      'position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:var(--z-toast)';
    document.body.append(layer);
  }
  return layer;
}

const token = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function centreOf(el: Element, at: 'centre' | 'top' = 'centre') {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: at === 'top' ? r.top + 4 : r.top + r.height / 2 };
}

function piece(css: string): HTMLSpanElement {
  const s = document.createElement('span');
  s.style.cssText = `position:absolute;pointer-events:none;${css}`;
  fxLayer().append(s);
  return s;
}

const done = (a: Animation, el: Element) =>
  a.finished.then(
    () => el.remove(),
    () => el.remove(),
  );

/** Eight short rays out of the element's centre (a big task ticked off). */
export function burst(el: Element) {
  if (reduced()) return;
  const { x, y } = centreOf(el);
  const color = token('--accent');
  for (let i = 0; i < 8; i++) {
    const r = piece(
      `left:${x - 1.5}px;top:${y - 4}px;width:3px;height:8px;border-radius:2px;background:${color}`,
    );
    const a = `rotate(${i * 45}deg)`;
    done(
      r.animate(
        [
          { opacity: 1, transform: `${a} translateY(-13px) scaleY(.6)` },
          { opacity: 1, transform: `${a} translateY(-20px)`, offset: 0.4 },
          { opacity: 0, transform: `${a} translateY(-27px) scaleY(.4)` },
        ],
        { duration: 520, easing: 'ease-out' },
      ),
      r,
    );
  }
}

/**
 * A little confetti thrown up and out of the element (its centre, or its top edge), falling under
 * gravity and gone in about a second. School blue, logo pink and heavy-day amber.
 */
export function confetti(el: Element, { count = 12, at = 'centre' as 'centre' | 'top' } = {}) {
  if (reduced()) return;
  const { x, y } = centreOf(el, at);
  const colors = [token('--accent'), token('--pink'), token('--warn'), token('--accent')];
  for (let i = 0; i < count; i++) {
    const round = i % 3 === 0;
    const w = round ? 6 : 4;
    const h = round ? 6 : 9;
    const c = piece(
      `left:${x - w / 2}px;top:${y - h / 2}px;width:${w}px;height:${h}px;border-radius:${round ? 99 : 1.5}px;background:${colors[i % colors.length]}`,
    );
    // A fan pointing up (-150° to -30°), with a little jitter.
    const angle =
      ((-150 + (i / Math.max(1, count - 1)) * 120 + (Math.random() * 14 - 7)) * Math.PI) / 180;
    const speed = 70 + Math.random() * 50;
    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed;
    const spin = (Math.random() < 0.5 ? -1 : 1) * (240 + Math.random() * 300);
    const frames: Keyframe[] = [];
    for (let s = 0; s <= 6; s++) {
      const t = (s / 6) * 0.95; // x = vx·t, y = vy·t + ½·g·t²
      frames.push({
        transform: `translate(${(vx * t * 1.15).toFixed(1)}px, ${(vy * t * 1.6 + 130 * t * t).toFixed(1)}px) rotate(${(spin * t).toFixed(0)}deg)`,
        opacity: s < 4 ? 1 : 1 - (s - 3) / 3,
      });
    }
    done(
      c.animate(frames, {
        duration: 950,
        delay: Math.random() * 50,
        easing: 'linear',
        fill: 'backwards',
      }),
      c,
    );
  }
}

/**
 * One soft ring out of a small round mark, in the mark's own color (the week's heaviest day on
 * the strip). The mark needs `position: relative`.
 */
export function ring(el: HTMLElement, delay = 0) {
  if (reduced()) return;
  const r = document.createElement('span');
  r.setAttribute('aria-hidden', 'true');
  r.style.cssText = `position:absolute;inset:0;border-radius:50%;border:1.5px solid ${getComputedStyle(el).backgroundColor};pointer-events:none;opacity:0`;
  el.append(r);
  done(
    r.animate(
      [
        { transform: 'scale(1)', opacity: 0.9 },
        { transform: 'scale(3.4)', opacity: 0 },
      ],
      { duration: 700, delay, easing: 'cubic-bezier(.2,.8,.2,1)' },
    ),
    r,
  );
}

/**
 * The element brightens once, on the navy band (a strip day whose count just changed). Opacity
 * only; the element needs `position: relative`.
 */
export function flash(el: HTMLElement) {
  if (reduced()) return;
  const f = document.createElement('span');
  f.setAttribute('aria-hidden', 'true');
  f.style.cssText =
    'position:absolute;inset:0;border-radius:inherit;background:var(--band-control-strong);pointer-events:none;opacity:0';
  el.append(f);
  done(
    f.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }], {
      duration: 300,
      easing: 'ease-out',
    }),
    f,
  );
}

/**
 * One bright band swept across the element (a bar). The band is drawn inside the element and
 * clipped to its shape, so the element needs `position: relative` (or any positioned layout).
 */
export function shine(el: HTMLElement, delay = 0) {
  if (reduced()) return;
  const clip = document.createElement('span');
  clip.setAttribute('aria-hidden', 'true');
  clip.style.cssText =
    'position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none';
  const band = document.createElement('span');
  band.style.cssText =
    'position:absolute;top:0;bottom:0;left:-60%;width:60%;background:linear-gradient(100deg,transparent,rgb(255 255 255/.35) 35%,rgb(255 255 255/.9) 50%,rgb(255 255 255/.35) 65%,transparent)';
  clip.append(band);
  el.append(clip);
  done(
    band.animate(
      [{ transform: 'translateX(0)' }, { transform: `translateX(${el.offsetWidth * 1.7}px)` }],
      {
        duration: 800,
        delay,
        easing: 'cubic-bezier(.2,.8,.2,1)',
      },
    ),
    clip,
  );
}
