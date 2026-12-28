import { describe, expect, it } from '@jest/globals';
import type { PersistedClient } from '@tanstack/react-query-persist-client';
import { CACHE_MAX_AGE_MS, STORIES_PER_LIST, isWorthSaving, trimFeedCache } from './feedCache';

const NOW = 1_800_000_000_000;

const query = (key: string | number, data: unknown, state: object = {}) =>
  ({
    queryKey: [key],
    queryHash: JSON.stringify([key]),
    state: { data, dataUpdatedAt: NOW, status: 'success', fetchStatus: 'idle', error: null, ...state },
  }) as any;

const client = (...queries: any[]): PersistedClient => ({
  timestamp: NOW,
  buster: '',
  clientState: { mutations: [], queries },
});

const keys = (c: PersistedClient) => c.clientState.queries.map(q => q.queryKey[0]);

describe('trimFeedCache', () => {
  it('keeps every id of a list but only the stories near the top', () => {
    const ids = Array.from({ length: 200 }, (_, i) => i + 1);
    const stories = ids.map(id => query(id, { id, type: 'story' }));
    const trimmed = trimFeedCache(client(query('newstories', ids), ...stories), NOW);

    expect(trimmed.clientState.queries[0].state.data).toHaveLength(200);
    expect(keys(trimmed)).toEqual(['newstories', ...ids.slice(0, STORIES_PER_LIST)]);
  });

  it('drops items that are in no saved list, and unknown lists', () => {
    const trimmed = trimFeedCache(
      client(query('topstories', [1]), query(1, {}), query(2, {}), query('search', [3]), query(3, {})),
      NOW,
    );
    expect(keys(trimmed)).toEqual(['topstories', 1]);
  });

  it('discards data older than the limit', () => {
    const old = { dataUpdatedAt: NOW - CACHE_MAX_AGE_MS - 1 };
    const trimmed = trimFeedCache(
      client(query('topstories', [1, 2]), query(1, {}), query(2, {}, old), query('newstories', [9], old)),
      NOW,
    );
    expect(keys(trimmed)).toEqual(['topstories', 1]);
  });

  it('saves data whose latest refetch failed, without the failure', () => {
    const failed = { status: 'error', error: new Error('offline'), fetchFailureCount: 2 };
    const trimmed = trimFeedCache(client(query('topstories', [1], failed), query(1, {}, failed)), NOW);

    expect(keys(trimmed)).toEqual(['topstories', 1]);
    for (const q of trimmed.clientState.queries) {
      expect(q.state).toMatchObject({ status: 'success', error: null, fetchFailureCount: 0 });
    }
  });
});

describe('isWorthSaving', () => {
  it('skips comments and queries with no data', () => {
    expect(isWorthSaving({ state: { data: { type: 'comment' } } })).toBe(false);
    expect(isWorthSaving({ state: {} })).toBe(false);
    expect(isWorthSaving({ state: { data: { type: 'story' } } })).toBe(true);
    expect(isWorthSaving({ state: { data: [1, 2] } })).toBe(true);
    expect(isWorthSaving({ state: { data: null } })).toBe(true);
  });
});
