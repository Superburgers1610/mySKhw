// The only module that reads the real clock. Pure code takes `now` as a parameter.
// The offset is the Dev Tool time-travel hook.

let offsetMs = 0;

export const now = (): Date => new Date(Date.now() + offsetMs);

export function setClockOffset(ms: number): void {
  offsetMs = ms;
}
