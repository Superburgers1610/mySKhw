/** A CSS color token as 0–1 RGB, via the browser's own parser (any syntax the token uses). */
export function tokenRgb(name: string, el: Element): [number, number, number] {
  const probe = document.createElement('span');
  probe.style.color = `var(${name})`;
  el.appendChild(probe);
  const m = getComputedStyle(probe).color.match(/[\d.]+/g) ?? ['0', '0', '0'];
  probe.remove();
  return [Number(m[0]) / 255, Number(m[1]) / 255, Number(m[2]) / 255];
}
