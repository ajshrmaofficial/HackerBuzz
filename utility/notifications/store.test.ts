import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockApplyPlan = jest.fn<(plan: unknown[]) => Promise<boolean>>();
const mockFetch = jest.fn<(type: string, id?: number) => Promise<unknown>>();
const mockStorage = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (k: string) => mockStorage.get(k) ?? null,
    setItem: async (k: string, v: string) => void mockStorage.set(k, v),
  },
}));
jest.mock('../notification', () => ({ applyPlan: (plan: unknown[]) => mockApplyPlan(plan) }));
jest.mock('../HN_Firebase', () => ({ fetch: (t: string, id?: number) => mockFetch(t, id) }));

type Store = typeof import('./store');
let store: Store;

beforeEach(() => {
  mockStorage.clear();
  mockApplyPlan.mockReset().mockResolvedValue(true);
  mockFetch.mockReset();
  jest.isolateModules(() => {
    store = require('./store');
  });
});

describe('update', () => {
  it('serialises concurrent rebuilds so cancel-all/schedule never interleave', async () => {
    const order: string[] = [];
    mockApplyPlan.mockImplementation(async () => {
      order.push('start');
      await new Promise(r => setTimeout(r, 10));
      order.push('end');
      return true;
    });
    await Promise.all([store.onStoryRead(), store.setPref('nudge', false), store.markPermissionPrompted()]);
    expect(order).toEqual(['start', 'end', 'start', 'end', 'start', 'end']);
  });

  it('survives a failing scheduler and keeps processing', async () => {
    mockApplyPlan.mockRejectedValueOnce(new Error('boom'));
    await store.setPref('nudge', false); // does not throw
    await store.setPref('streak', false);
    expect(store.getState().prefs).toMatchObject({ nudge: false, streak: false });
  });

  it('persists state and restores it in a fresh session', async () => {
    await store.setDigest({ enabled: true, hour: 7, minute: 30 });
    let fresh: Store;
    jest.isolateModules(() => {
      fresh = require('./store');
    });
    await fresh!.ensureLoaded();
    expect(fresh!.getState().digest).toMatchObject({ enabled: true, hour: 7, minute: 30 });
  });

  it('records no pending reminders when permission is missing', async () => {
    mockApplyPlan.mockResolvedValue(false);
    await store.syncBookmarks([1]);
    await store.fillBookmarkTitles(async () => 'A story');
    expect(store.getState().pending).toEqual([]);
  });
});

describe('bookmarks', () => {
  it('adds and removes reminder metadata to mirror the bookmark set', async () => {
    await store.syncBookmarks([1, 2]);
    expect(store.getState().bookmarks.map(b => b.id)).toEqual([1, 2]);
    await store.syncBookmarks([2]);
    expect(store.getState().bookmarks.map(b => b.id)).toEqual([2]);
  });

  it('does not reschedule when nothing changed', async () => {
    await store.syncBookmarks([1]);
    mockApplyPlan.mockClear();
    await store.syncBookmarks([1]);
    expect(mockApplyPlan).not.toHaveBeenCalled();
  });

  it('fills titles, tolerating failures for individual stories', async () => {
    await store.syncBookmarks([1, 2]);
    await store.fillBookmarkTitles(async id => {
      if (id === 2) throw new Error('offline');
      return 'First';
    });
    expect(store.getState().bookmarks.map(b => b.title)).toEqual(['First', '']);
  });

  it('marks a bookmark read when its story is opened, and records the streak day', async () => {
    await store.syncBookmarks([5]);
    await store.onStoryRead(5);
    const s = store.getState();
    expect(s.bookmarks[0].unread).toBe(false);
    expect(s.streak).toBe(1);
    expect(s.lastActiveDay).not.toBeNull();
  });
});

describe('digest cache', () => {
  it('caches the first live stories, skipping dead or deleted ones', async () => {
    mockFetch.mockImplementation(async (type, id) => {
      if (type === 'topstories') return [10, 11, 12];
      if (id === 10) return { id: 10, title: 'Dead', dead: true };
      if (id === 11) return { id: 11, title: 'Alive' };
      return { id: 12, title: 'Also alive' };
    });
    await store.setDigest({ enabled: true });
    expect(store.getState().cachedStories.map(c => c.title)).toEqual(['Alive', 'Also alive']);
    expect(store.getState().cachedAt).not.toBeNull();
  });

  it('keeps working offline (falls back to whatever is cached)', async () => {
    mockFetch.mockRejectedValue(new Error('offline'));
    await store.setDigest({ enabled: true });
    expect(store.getState().cachedStories).toEqual([]);
  });

  it('drops titles cached for the other category when the category changes', async () => {
    mockFetch.mockImplementation(async type => (type === 'topstories' ? [1] : { id: 1, title: 'Top one' }));
    await store.setDigest({ enabled: true });
    expect(store.getState().cachedStories).toHaveLength(1);
    mockFetch.mockImplementation(async type => (type === 'beststories' ? [2] : { id: 2, title: 'Best one' }));
    await store.setDigest({ category: 'best' });
    expect(store.getState().cachedStories.map(c => c.title)).toEqual(['Best one']);
  });

  it('does not hit the network while the digest is off', async () => {
    await store.onForeground();
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
