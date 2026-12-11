/**
 * The room from `el`'s top to the bottom of the window, less its ancestors' bottom padding (the
 * page's, and the phone nav's room): how tall `el` can be without the page scrolling.
 */
export function roomBelow(el: HTMLElement): number {
  let below = 0;
  for (let p = el.parentElement; p; p = p.parentElement)
    below += parseFloat(getComputedStyle(p).paddingBottom) || 0;
  return window.innerHeight - (el.getBoundingClientRect().top + window.scrollY) - below;
}
