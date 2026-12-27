const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

export function createLimiter(limits, now = Date.now) {
  // A single bounded event list contains only IDs and timestamps, never prompts.
  // In-flight reservations protect the concurrency limit even across window expiry.
  let events = [];
  const active = new Set();

  return Object.freeze({
    reserve(userId) {
      const time = now();
      const minuteStart = time - MINUTE_MS;
      const dayStart = time - DAY_MS;
      events = events.filter(event => event.at > dayStart);
      if (active.has(userId)) return { ok: false, reason: 'busy_user' };
      if (active.size >= limits.concurrent) return { ok: false, reason: 'busy_global' };
      if (events.length >= limits.globalDay) return { ok: false, reason: 'daily' };
      const minuteEvents = events.filter(event => event.at > minuteStart);
      if (minuteEvents.length >= limits.globalMinute) return { ok: false, reason: 'global_minute' };
      if (minuteEvents.filter(event => event.userId === userId).length >= limits.userMinute) {
        return { ok: false, reason: 'user_minute' };
      }
      active.add(userId);
      events.push({ at: time, userId });
      let released = false;
      return Object.freeze({
        ok: true,
        release() {
          if (!released) {
            released = true;
            active.delete(userId);
          }
        },
      });
    },
  });
}
