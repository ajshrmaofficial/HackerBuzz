import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockStorage = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (k: string) => mockStorage.get(k) ?? null,
    setItem: async (k: string, v: string) => void mockStorage.set(k, v),
  },
}));

type Store = typeof import('./store');

/** A store as it is after the app restarts. */
function freshStore(): Store {
  let store: Store;
  jest.isolateModules(() => {
    store = require('./store');
  });
  return store!;
}

const story = { id: 7, type: 'story' as const, by: 'a', time: 1, title: 'Seven', descendants: 4 };

beforeEach(() => mockStorage.clear());

describe('history store', () => {
  it('reports the earlier opening, or none the first time', async () => {
    const store = freshStore();
    expect(await store.openDiscussion(story)).toBeUndefined();
    const first = store.getState().opened[7].openedAt;
    expect(await store.openDiscussion(story)).toBe(first);
  });

  it('survives a restart', async () => {
    const before = freshStore();
    await before.beginVisit();
    await before.seeStories('beststories', [7, 8]);
    await before.openDiscussion(story);

    const after = freshStore();
    await after.ensureLoaded();
    expect(after.getState().opened[7]).toMatchObject({ title: 'Seven', descendants: 4 });
    expect(after.getState().lists.beststories.current).toEqual([7, 8]);
  });

  it('does not overwrite saved history when changed before it has loaded', async () => {
    await freshStore().openDiscussion(story);
    const after = freshStore();
    await after.seeStories('beststories', [1]); // no explicit load first
    expect(after.getState().opened[7]).toBeDefined();
    expect(JSON.parse(mockStorage.get('history.v1')!).opened[7]).toBeDefined();
  });

  it('starts empty if the saved value is unreadable', async () => {
    mockStorage.set('history.v1', '{nope');
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const store = freshStore();
    await store.ensureLoaded();
    expect(store.getState().opened).toEqual({});
    warn.mockRestore();
  });
});
