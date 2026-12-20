import { describe, expect, it } from '@jest/globals';
import {
  NotifState,
  at,
  currentStreak,
  dayKey,
  initialState,
  learnReadingTime,
  pendingFromPlan,
  planNotifications,
  recordActivity,
  recordSession,
  refillFreezes,
  settleReminders,
} from './planner';

const DAY = 86_400_000;
// Wednesday 2026-12-16, 10:00 local.
const NOW = new Date(2026, 11, 16, 10, 0, 0);

const make = (patch: Partial<NotifState> = {}): NotifState => ({ ...initialState(), ...patch });
const ids = (s: NotifState, now = NOW) => planNotifications(s, now).map(p => p.id);

describe('planNotifications: digest', () => {
  const digestOn = (extra: Partial<NotifState> = {}) =>
    make({ digest: { enabled: true, category: 'top', hour: 9, minute: 30 }, ...extra });

  it('schedules one digest per day at the chosen time, dropping times already past', () => {
    const plan = planNotifications(digestOn(), NOW); // 09:30 today already passed
    const digests = plan.filter(p => p.channel === 'digest');
    expect(digests.map(p => p.id)).toEqual(['digest-1', 'digest-2', 'digest-3', 'digest-4', 'digest-5', 'digest-6']);
    for (const d of digests) {
      expect(d.fireAt.getHours()).toBe(9);
      expect(d.fireAt.getMinutes()).toBe(30);
    }
  });

  it('includes today when the digest time is still ahead', () => {
    const early = new Date(2026, 11, 16, 7, 0, 0);
    expect(ids(digestOn(), early)[0]).toBe('digest-0');
  });

  it('uses the live title for today, a "yesterday" hook for tomorrow, then generic copy', () => {
    const early = new Date(2026, 11, 16, 7, 0, 0);
    const s = digestOn({ cachedStories: [{ id: 42, title: 'Show HN: A thing' }], cachedAt: early.getTime() });
    const [d0, d1, d2] = planNotifications(s, early);
    expect(d0.title).toBe('Top on HN: Show HN: A thing');
    expect(d0.data).toEqual({ storyId: 42 });
    expect(d1.title).toBe("Yesterday's #1: Show HN: A thing");
    expect(d2.title).not.toContain('Show HN');
    expect(d2.data).toEqual({});
  });

  it('falls back to generic copy with an empty cache (offline first launch)', () => {
    const plan = planNotifications(digestOn(), NOW);
    expect(plan[0].title).not.toMatch(/Top on HN|Yesterday/);
  });

  it('does not schedule generic nudges while the digest is on', () => {
    expect(planNotifications(digestOn(), NOW).some(p => p.channel === 'nudge')).toBe(false);
  });
});

describe('planNotifications: nudges back off on days 1, 3, 7', () => {
  it('schedules exactly three nudges at the default time', () => {
    const plan = planNotifications(make(), NOW);
    expect(plan.map(p => p.id)).toEqual(['nudge-1', 'nudge-3', 'nudge-7']);
    expect(dayKey(plan[0].fireAt)).toBe(dayKey(at(NOW, 1, 12)));
    expect(plan[0].fireAt.getHours()).toBe(9);
  });

  it('respects the nudge switch', () => {
    expect(planNotifications(make({ prefs: { nudge: false, streak: true, bookmark: true } }), NOW)).toEqual([]);
  });

  it('clamps a learned night-owl time into quiet hours', () => {
    const opens = Array.from({ length: 8 }, (_, i) => new Date(2026, 11, 8 + i, 2, 10).getTime());
    const [first] = planNotifications(make({ opens }), NOW);
    expect(first.fireAt.getHours()).toBe(8);
  });
});

describe('planNotifications: streak', () => {
  const todayKey = dayKey(NOW);
  const yesterdayKey = dayKey(at(NOW, -1, 12));
  const withStreak = (patch: Partial<NotifState>) => make({ streak: 5, ...patch });

  it('reminds this evening when not yet active today', () => {
    const plan = planNotifications(withStreak({ lastActiveDay: yesterdayKey }), NOW);
    const streak = plan.find(p => p.id === 'streak')!;
    expect(dayKey(streak.fireAt)).toBe(todayKey);
    expect(streak.fireAt.getHours()).toBe(20);
    expect(streak.title).toContain('5-day');
  });

  it('moves the reminder to tomorrow once active today (self-cancelling)', () => {
    const plan = planNotifications(withStreak({ lastActiveDay: todayKey }), NOW);
    const streak = plan.find(p => p.id === 'streak')!;
    expect(dayKey(streak.fireAt)).toBe(dayKey(at(NOW, 1, 12)));
  });

  it('is skipped under 3 days, when switched off, and when 20:00 has passed', () => {
    expect(ids(withStreak({ streak: 2, lastActiveDay: yesterdayKey }))).not.toContain('streak');
    expect(
      ids(withStreak({ lastActiveDay: yesterdayKey, prefs: { nudge: true, streak: false, bookmark: true } })),
    ).not.toContain('streak');
    const late = new Date(2026, 11, 16, 21, 0);
    expect(ids(withStreak({ lastActiveDay: yesterdayKey }), late)).not.toContain('streak');
  });

  it('is skipped for a streak that already died', () => {
    const stale = dayKey(at(NOW, -4, 12));
    expect(ids(withStreak({ lastActiveDay: stale }))).not.toContain('streak');
  });

  it('still warns when a missed day can be covered by a freeze', () => {
    const dayBefore = dayKey(at(NOW, -2, 12));
    expect(ids(withStreak({ lastActiveDay: dayBefore, freezes: 1 }))).toContain('streak');
    expect(ids(withStreak({ lastActiveDay: dayBefore, freezes: 0 }))).not.toContain('streak');
  });
});

describe('planNotifications: bookmarks', () => {
  const bm = (patch = {}) => ({
    id: 7,
    title: 'Why SQLite is everywhere',
    savedAt: NOW.getTime() - 2 * DAY,
    unread: true,
    reminders: 0,
    ...patch,
  });

  it('reminds about the oldest eligible unread bookmark, deep-linked', () => {
    const s = make({
      bookmarks: [bm({ id: 9, title: 'Newer', savedAt: NOW.getTime() - 1.5 * DAY }), bm()],
    });
    const p = planNotifications(s, NOW).find(x => x.channel === 'bookmark')!;
    expect(p.body).toBe('Why SQLite is everywhere');
    expect(p.data).toEqual({ storyId: 7 });
    expect(p.bookmarkId).toBe(7);
  });

  it.each([
    ['read', { unread: false }],
    ['already reminded twice', { reminders: 2 }],
    ['saved less than a day ago', { savedAt: NOW.getTime() - 3_600_000 }],
    ['has no title yet', { title: '' }],
  ])('is skipped when the bookmark is %s', (_name, patch) => {
    expect(planNotifications(make({ bookmarks: [bm(patch)] }), NOW).some(p => p.channel === 'bookmark')).toBe(false);
  });

  it('respects the bookmark switch', () => {
    const s = make({ bookmarks: [bm()], prefs: { nudge: true, streak: true, bookmark: false } });
    expect(planNotifications(s, NOW).some(p => p.channel === 'bookmark')).toBe(false);
  });

  it('waits two days after the previous reminder', () => {
    const s = make({ bookmarks: [bm({ reminders: 1, lastRemindedAt: NOW.getTime() })] });
    const p = planNotifications(s, NOW).find(x => x.channel === 'bookmark')!;
    expect(dayKey(p.fireAt)).toBe(dayKey(at(NOW, 2, 12)));
  });

  it('is folded into the digest body instead of a separate notification', () => {
    const s = make({
      digest: { enabled: true, category: 'top', hour: 9, minute: 0 },
      bookmarks: [bm()],
    });
    const plan = planNotifications(s, NOW);
    expect(plan.some(p => p.channel === 'bookmark')).toBe(false);
    const folded = plan.filter(p => p.body.includes('Why SQLite is everywhere'));
    expect(folded).toHaveLength(1);
    expect(folded[0].bookmarkId).toBe(7);
  });

  it('never pins the reminder to now+2 days, so daily openers still get it', () => {
    const p = planNotifications(make({ bookmarks: [bm()] }), NOW).find(x => x.channel === 'bookmark')!;
    expect(dayKey(p.fireAt)).toBe(dayKey(at(NOW, 1, 12)));
  });
});

describe('settleReminders', () => {
  it('counts a reminder once its fire time has passed, and only then', () => {
    const fireAt = at(NOW, 1, 9).getTime();
    const s = make({
      bookmarks: [{ id: 7, title: 't', savedAt: 0, unread: true, reminders: 0 }],
      pending: [{ bookmarkId: 7, fireAt }],
    });
    expect(settleReminders(s, NOW).bookmarks[0].reminders).toBe(0);
    const after = settleReminders(s, at(NOW, 2, 9));
    expect(after.bookmarks[0].reminders).toBe(1);
    expect(after.bookmarks[0].lastRemindedAt).toBe(fireAt);
    expect(after.pending).toEqual([]);
  });

  it('round-trips with pendingFromPlan', () => {
    const s = make({
      bookmarks: [{ id: 7, title: 't', savedAt: NOW.getTime() - 2 * DAY, unread: true, reminders: 0 }],
    });
    const pending = pendingFromPlan(planNotifications(s, NOW));
    expect(pending).toHaveLength(1);
    expect(pending[0].bookmarkId).toBe(7);
  });
});

describe('planNotifications: general', () => {
  it('drops anything not at least a minute in the future', () => {
    const s = make({ digest: { enabled: true, category: 'top', hour: 10, minute: 0 } });
    expect(ids(s, NOW)).not.toContain('digest-0');
    const justBefore = new Date(2026, 11, 16, 9, 59, 30);
    expect(ids(s, justBefore)).not.toContain('digest-0');
  });

  it('stays far below the iOS 64 pending-notification limit', () => {
    const bookmarks = Array.from({ length: 50 }, (_, i) => ({
      id: i, title: `b${i}`, savedAt: 0, unread: true, reminders: 0,
    }));
    const s = make({ streak: 9, lastActiveDay: dayKey(NOW), bookmarks, digest: { enabled: true, category: 'best', hour: 9, minute: 0 } });
    expect(planNotifications(s, NOW).length).toBeLessThanOrEqual(10);
  });

  it('keeps wall-clock times across a DST change (no 24h arithmetic)', () => {
    // US DST begins 2026-03-08. Whatever TZ the test runs in, 09:00 must stay 09:00.
    const before = new Date(2026, 2, 6, 12, 0);
    const s = make({ digest: { enabled: true, category: 'top', hour: 9, minute: 0 } });
    for (const p of planNotifications(s, before)) expect(p.fireAt.getHours()).toBe(9);
  });

  it('is deterministic: the same inputs give the same plan', () => {
    const s = make({ streak: 4, lastActiveDay: dayKey(at(NOW, -1, 12)) });
    expect(planNotifications(s, NOW)).toEqual(planNotifications(s, NOW));
  });
});

describe('learnReadingTime', () => {
  const nowMs = NOW.getTime();
  const open = (daysAgo: number, h: number, m = 0) => new Date(2026, 11, 16 - daysAgo, h, m).getTime();

  it('finds the habitual hour', () => {
    const opens = [1, 2, 3, 4, 5, 6].map(d => open(d, 21, 5));
    expect(learnReadingTime(opens, nowMs)).toEqual({ hour: 21, minute: 0 });
  });

  it('returns null with too little data', () => {
    expect(learnReadingTime([open(1, 8), open(2, 8)], nowMs)).toBeNull();
  });

  it('returns null when habits are scattered', () => {
    const opens = [6, 9, 12, 15, 18, 21, 23, 3].map((h, i) => open(i + 1, h));
    expect(learnReadingTime(opens, nowMs)).toBeNull();
  });

  it('wraps around midnight', () => {
    // Opens split either side of midnight still peak next to it.
    const opens = [0, 1, 2, 3, 4, 5].map(d => open(d + 1, d % 2 ? 23 : 0, d % 2 ? 50 : 10));
    const t = learnReadingTime(opens, nowMs);
    expect(t).not.toBeNull();
    expect([23, 0]).toContain(t!.hour);
  });

  it('weights recent sessions more than old ones', () => {
    const old = [40, 41, 42, 43, 44].map(d => open(d, 7));
    const recent = [1, 2, 3, 4, 5].map(d => open(d, 22));
    expect(learnReadingTime([...old, ...recent], nowMs)?.hour).toBe(22);
  });
});

describe('recordSession / recordActivity / freezes', () => {
  it('ignores app switching within 30 minutes and keeps only the last 30', () => {
    let s = make();
    s = recordSession(s, 1_000_000_000);
    expect(recordSession(s, 1_000_000_000 + 29 * 60_000).opens).toHaveLength(1);
    expect(recordSession(s, 1_000_000_000 + 31 * 60_000).opens).toHaveLength(2);
    for (let i = 0; i < 40; i++) s = recordSession(s, 2_000_000_000 + i * DAY / 4);
    expect(s.opens).toHaveLength(30);
  });

  it('extends, freezes, and resets the streak', () => {
    const yesterday = dayKey(at(NOW, -1, 12));
    const dayBefore = dayKey(at(NOW, -2, 12));
    expect(recordActivity(make({ streak: 4, lastActiveDay: yesterday }), NOW).streak).toBe(5);
    const frozen = recordActivity(make({ streak: 4, lastActiveDay: dayBefore, freezes: 1 }), NOW);
    expect(frozen).toMatchObject({ streak: 5, freezes: 0 });
    expect(recordActivity(make({ streak: 4, lastActiveDay: dayBefore, freezes: 0 }), NOW).streak).toBe(1);
    expect(recordActivity(make({ streak: 4, lastActiveDay: null }), NOW).streak).toBe(1);
  });

  it('is idempotent within a day', () => {
    const s = recordActivity(make(), NOW);
    expect(recordActivity(s, NOW)).toBe(s);
  });

  it('displays a dead streak as 0', () => {
    expect(currentStreak(make({ streak: 9, lastActiveDay: dayKey(at(NOW, -2, 12)) }), NOW)).toBe(0);
    expect(currentStreak(make({ streak: 9, lastActiveDay: dayKey(at(NOW, -1, 12)) }), NOW)).toBe(9);
  });

  it('refills one freeze per week, never stacking', () => {
    const s = refillFreezes(make(), NOW);
    expect(s.freezes).toBe(1);
    expect(refillFreezes({ ...s, freezes: 0 }, at(NOW, 1, 10)).freezes).toBe(0); // same week
    expect(refillFreezes({ ...s, freezes: 0 }, at(NOW, 7, 10)).freezes).toBe(1); // next week
    expect(refillFreezes(s, at(NOW, 7, 10)).freezes).toBe(1);
  });
});
