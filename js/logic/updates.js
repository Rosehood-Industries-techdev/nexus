// When to look for a new version of the phone app, and when to mention one.
const DAY = 86400000;
export const LATER_DAYS = 3;

/** Is version `a` newer than `b`? Compares "1.1.10" with "1.1.9" number by number. */
export function isNewer(a, b) {
  const parts = v => (/^\d+(\.\d+)*/.exec(String(v || ''))?.[0] || '').split('.').map(Number);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}
/** Once a day is enough. A time in the future means the phone's clock was wrong. */
export const checkDue = (checkedAt, now = Date.now()) => !checkedAt || now - checkedAt >= DAY || checkedAt > now;
/** The newer version to mention on the Home screen, or null. `later`: { version, until } after the user put it off. */
export function updateToShow({ latest, later }, current, now = Date.now()) {
  if (!current || !isNewer(latest?.version, current)) return null;
  return later?.version === latest.version && later.until > now ? null : latest;
}
