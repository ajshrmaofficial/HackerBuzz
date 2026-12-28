/**
 * Pure notification planner. No React Native / Expo imports on purpose:
 * state + now in, list of notifications out. Unit-testable without a device.
 *
 * See the design notes: the whole schedule is rebuilt from scratch on every
 * activity, using one-shot DATE triggers only.
 */

export type Channel = 'digest' | 'nudge' | 'streak' | 'bookmark';

export interface Planned {
  id: string;
  fireAt: Date;
  title: string;
  body: string;
  channel: Channel;
  data?: { storyId?: number };
  /** Set when this notification surfaces a saved bookmark (for reminder bookkeeping). */
  bookmarkId?: number;
}

export interface BookmarkMeta {
  id: number;
  title: string;
  savedAt: number;
  unread: boolean;
  /** How many reminders have actually fired for this bookmark. */
  reminders: number;
  lastRemindedAt?: number;
}

export interface NotifState {
  /** Last 30 session starts (ms). */
  opens: number[];
  /** 'YYYY-M-D' in local time. */
  lastActiveDay: string | null;
  streak: number;
  freezes: number;
  /** Local date key of the Monday of the week freezes were last refilled. */
  freezeWeek: string | null;
  digest: {
    enabled: boolean;
    category: 'top' | 'best';
    hour: number;
    minute: number;
  };
  /** Per-type switches (digest has its own `enabled`). */
  prefs: { nudge: boolean; streak: boolean; bookmark: boolean };
  bookmarks: BookmarkMeta[];
  /** Titles of the current top stories for the digest category. */
  cachedStories: { id: number; title: string }[];
  cachedAt: number | null;
  /** Bookmark reminders we scheduled; used to count them once they have fired. */
  pending: { bookmarkId: number; fireAt: number }[];
  /** We have already shown the "want reminders?" explainer once. */
  permissionPrompted: boolean;
}

export const HORIZON = 7;
export const STREAK_HOUR = 20;
export const MIN_STREAK_TO_NUDGE = 3;
export const DEFAULT_NUDGE = { hour: 9, minute: 0 };
export const NUDGE_OFFSETS = [1, 3, 7];
export const MAX_BOOKMARK_REMINDERS = 2;
/** Minimum gap between two reminders for the same bookmark. */
export const BOOKMARK_GAP_DAYS = 2;
export const QUIET_START_HOUR = 8;
export const QUIET_END_HOUR = 21;
/** A session, or visit, starts at least this long after the previous one started. */
export const SESSION_GAP_MS = 30 * 60_000;

const DAY_MS = 86_400_000;

export const DIGEST_COPY = [
  'Your HN digest is ready ☕',
  'Fresh from the front page',
  'The best of HN, while it’s hot',
];
export const NUDGE_COPY = [
  'Want to check on your feed? 👀',
  'HN has been busy while you were away',
  'Your feed misses you (a little)',
];

export function initialState(): NotifState {
  return {
    opens: [],
    lastActiveDay: null,
    streak: 0,
    freezes: 0,
    freezeWeek: null,
    digest: { enabled: false, category: 'top', hour: 9, minute: 0 },
    prefs: { nudge: true, streak: true, bookmark: true },
    bookmarks: [],
    cachedStories: [],
    cachedAt: null,
    pending: [],
    permissionPrompted: false,
  };
}

// ---------------------------------------------------------------- helpers

export const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

/** Local-time date math (DST-safe: never add 24h in ms). */
export function at(base: Date, dayOffset: number, hour: number, minute = 0) {
  const d = new Date(base);
  d.setDate(base.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d;
}

export const clampQuiet = (t: { hour: number; minute: number }) => ({
  hour: Math.min(Math.max(t.hour, QUIET_START_HOUR), QUIET_END_HOUR),
  minute: t.minute,
});

/**
 * Oldest unread bookmark eligible for a reminder firing at `fireAt`.
 * Age ("saved at least a day ago") is judged when planning (`now`); the gap
 * between reminders is judged at delivery time (`fireAt`).
 */
export function pickBookmark(bms: BookmarkMeta[], now: Date, fireAt: Date): BookmarkMeta | undefined {
  const t = fireAt.getTime();
  return bms
    .filter(
      b =>
        b.unread &&
        !!b.title &&
        b.reminders < MAX_BOOKMARK_REMINDERS &&
        now.getTime() - b.savedAt >= DAY_MS &&
        // 1h slack so "exactly 2 days later at the same time" still qualifies across DST
        (b.lastRemindedAt == null || t - b.lastRemindedAt >= BOOKMARK_GAP_DAYS * DAY_MS - 3_600_000),
    )
    .sort((a, b) => a.savedAt - b.savedAt)[0];
}

/**
 * The streak as the user should see it: if the last active day is older than
 * yesterday the streak is dead, even before the next rebuild.
 */
export function currentStreak(s: NotifState, now = new Date()): number {
  if (!s.lastActiveDay) return 0;
  if (s.lastActiveDay === dayKey(now)) return s.streak;
  if (s.lastActiveDay === dayKey(at(now, -1, 12))) return s.streak;
  return 0;
}

/** Streak that is still savable today (alive, or one missed day covered by a freeze). */
function savableStreak(s: NotifState, now: Date): number {
  const alive = currentStreak(s, now);
  if (alive > 0) return alive;
  if (s.freezes > 0 && s.lastActiveDay === dayKey(at(now, -2, 12))) return s.streak;
  return 0;
}

// ------------------------------------------------------- reading-time model

const SLOTS = 48; // 30-minute buckets
const HALF_LIFE_DAYS = 14;

const slotOf = (ts: number) => {
  const d = new Date(ts);
  return d.getHours() * 2 + (d.getMinutes() >= 30 ? 1 : 0);
};

/** Recency-weighted, smoothed histogram of session starts. Null if not confident. */
export function learnReadingTime(opens: number[], now = Date.now()) {
  const hist: number[] = new Array(SLOTS).fill(0);
  for (const ts of opens) {
    const ageDays = (now - ts) / DAY_MS;
    hist[slotOf(ts)] += Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
  }
  const smooth = hist.map(
    (_, i) => 0.25 * hist[(i - 1 + SLOTS) % SLOTS] + 0.5 * hist[i] + 0.25 * hist[(i + 1) % SLOTS],
  );

  let peak = 0;
  smooth.forEach((v, i) => {
    if (v > smooth[peak]) peak = i;
  });

  const total = hist.reduce((a, b) => a + b, 0);
  const confident = opens.length >= 5 && total > 0 && smooth[peak] / total >= 0.3;
  return confident ? { hour: Math.floor(peak / 2), minute: (peak % 2) * 30 } : null;
}

// ------------------------------------------------------------- state updates

/** A session counts only if the previous one was at least 30 minutes ago. */
export function recordSession(s: NotifState, nowMs: number): NotifState {
  const last = s.opens[s.opens.length - 1];
  if (last && nowMs - last < SESSION_GAP_MS) return s;
  return { ...s, opens: [...s.opens, nowMs].slice(-30) };
}

/** A meaningful action (reading a story). Advances / resets the streak. */
export function recordActivity(s: NotifState, now = new Date()): NotifState {
  const today = dayKey(now);
  if (s.lastActiveDay === today) return s;
  const yesterday = dayKey(at(now, -1, 12));
  const dayBefore = dayKey(at(now, -2, 12));

  if (s.lastActiveDay === yesterday) return { ...s, lastActiveDay: today, streak: s.streak + 1 };
  if (s.lastActiveDay === dayBefore && s.freezes > 0)
    return { ...s, lastActiveDay: today, streak: s.streak + 1, freezes: s.freezes - 1 };
  return { ...s, lastActiveDay: today, streak: 1 };
}

/** One free "missed day" per calendar week (weeks start on Monday, local time). */
export function refillFreezes(s: NotifState, now = new Date()): NotifState {
  const daysSinceMonday = (now.getDay() + 6) % 7;
  const week = dayKey(at(now, -daysSinceMonday, 12));
  if (s.freezeWeek === week) return s;
  return { ...s, freezeWeek: week, freezes: 1 };
}

/**
 * Count bookmark reminders that have fired by now. The OS gives no callback
 * when a scheduled notification is delivered, so we infer it from fireAt.
 */
export function settleReminders(s: NotifState, now = new Date()): NotifState {
  if (s.pending.length === 0) return s;
  const fired = s.pending.filter(p => p.fireAt <= now.getTime());
  if (fired.length === 0) return s;
  const bookmarks = s.bookmarks.map(b => {
    const mine = fired.filter(p => p.bookmarkId === b.id);
    if (mine.length === 0) return b;
    return {
      ...b,
      reminders: b.reminders + mine.length,
      lastRemindedAt: Math.max(...mine.map(p => p.fireAt)),
    };
  });
  return { ...s, bookmarks, pending: s.pending.filter(p => p.fireAt > now.getTime()) };
}

export function pendingFromPlan(plan: Planned[]): NotifState['pending'] {
  return plan
    .filter(p => p.bookmarkId != null)
    .map(p => ({ bookmarkId: p.bookmarkId as number, fireAt: p.fireAt.getTime() }));
}

// ------------------------------------------------------------------ planner

function digestContent(s: NotifState, i: number, now: Date) {
  const top = s.cachedStories[0];
  const cachedDay = s.cachedAt != null ? dayKey(new Date(s.cachedAt)) : null;
  const fireDay = dayKey(at(now, i, 12));
  const dayBeforeFire = dayKey(at(now, i - 1, 12));
  const label = s.digest.category === 'best' ? 'best' : 'top';

  if (top && cachedDay === fireDay) {
    return {
      title: `Top on HN: ${top.title}`,
      body: `Tap for today's ${label} stories.`,
      data: { storyId: top.id },
    };
  }
  // A title that is a day old is a hook, not news.
  if (top && cachedDay === dayBeforeFire) {
    return {
      title: `Yesterday's #1: ${top.title}`,
      body: `See what's on top today.`,
      data: { storyId: top.id },
    };
  }
  return {
    title: DIGEST_COPY[i % DIGEST_COPY.length],
    body: `Tap for today's ${label} stories.`,
    data: {} as { storyId?: number },
  };
}

export function planNotifications(s: NotifState, now = new Date()): Planned[] {
  const plan: Planned[] = [];
  const activeToday = s.lastActiveDay === dayKey(now);
  const habit = clampQuiet(learnReadingTime(s.opens, now.getTime()) ?? DEFAULT_NUDGE);
  const morning = s.digest.enabled ? { hour: s.digest.hour, minute: s.digest.minute } : habit;

  // One bookmark reminder per rebuild, on the first day it is eligible.
  // Eligible from tomorrow on (not day 2): rebuilds happen on every open, so a
  // reminder pinned to "now + 2 days" would be cancelled for anyone who opens
  // the app daily and they would never see it.
  let bookmarkDay = -1;
  let bookmark: BookmarkMeta | undefined;
  if (s.prefs.bookmark) {
    for (let i = 1; i < HORIZON; i++) {
      bookmark = pickBookmark(s.bookmarks, now, at(now, i, morning.hour, morning.minute));
      if (bookmark) {
        bookmarkDay = i;
        break;
      }
    }
  }

  for (let i = 0; i <= HORIZON; i++) {
    let p: Planned | null = null;

    if (s.digest.enabled) {
      if (i < HORIZON) {
        const c = digestContent(s, i, now);
        p = {
          id: `digest-${i}`,
          channel: 'digest',
          fireAt: at(now, i, s.digest.hour, s.digest.minute),
          title: c.title,
          body: c.body,
          data: c.data,
        };
        if (i === bookmarkDay && bookmark) {
          p.body += ` You also saved “${bookmark.title}”.`;
          p.bookmarkId = bookmark.id;
        }
      }
    } else if (i === bookmarkDay && bookmark) {
      p = {
        id: 'bookmark',
        channel: 'bookmark',
        fireAt: at(now, i, habit.hour, habit.minute),
        title: 'Still want to read this?',
        body: bookmark.title,
        data: { storyId: bookmark.id },
        bookmarkId: bookmark.id,
      };
    } else if (s.prefs.nudge && NUDGE_OFFSETS.includes(i)) {
      p = {
        id: `nudge-${i}`,
        channel: 'nudge',
        fireAt: at(now, i, habit.hour, habit.minute),
        title: NUDGE_COPY[NUDGE_OFFSETS.indexOf(i)],
        body: 'Tap to catch up.',
      };
    }
    if (p) plan.push(p);
  }

  // Evening slot: streak at risk. Self-cancelling because activity rebuilds the plan.
  const streak = savableStreak(s, now);
  if (s.prefs.streak && streak >= MIN_STREAK_TO_NUDGE) {
    plan.push({
      id: 'streak',
      channel: 'streak',
      fireAt: at(now, activeToday ? 1 : 0, STREAK_HOUR),
      title: `Your ${streak}-day streak ends tonight 🔥`,
      body: 'Read one story to keep it alive.',
    });
  }

  return plan.filter(p => p.fireAt.getTime() > now.getTime() + 60_000);
}
