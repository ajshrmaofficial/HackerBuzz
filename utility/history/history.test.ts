import { describe, expect, it } from '@jest/globals';
import { SESSION_GAP_MS } from '../notifications/planner';
import {
  HistoryState,
  MAX_OPENED,
  MAX_SEEN_PER_LIST,
  addedComments,
  initialHistory,
  isNewComment,
  isNewStory,
  markSeen,
  recordOpening,
  startVisit,
} from './history';

const T0 = 1_700_000_000_000;
const story = (id: number, openedAt = T0, descendants = 0) => ({ id, title: `Story ${id}`, openedAt, descendants });

/** A history whose first visit showed `ids` in `best`, now on its second visit. */
function secondVisit(ids: number[]): HistoryState {
  const first = markSeen(startVisit(initialHistory(), T0), 'best', ids);
  return startVisit(first, T0 + SESSION_GAP_MS);
}

describe('new stories', () => {
  it('marks nothing on the first visit to a list', () => {
    const s = markSeen(startVisit(initialHistory(), T0), 'best', [1, 2]);
    expect(isNewStory(s, 'best', 1)).toBe(false);
    expect(isNewStory(s, 'best', 3)).toBe(false);
  });

  it('marks only ids that no earlier visit showed', () => {
    const s = secondVisit([1, 2]);
    expect(isNewStory(s, 'best', 1)).toBe(false);
    expect(isNewStory(s, 'best', 3)).toBe(true);
  });

  it('keeps the mark for the whole visit, then drops it', () => {
    const seen = markSeen(secondVisit([1]), 'best', [1, 3]);
    expect(isNewStory(seen, 'best', 3)).toBe(true);
    const soon = startVisit(seen, T0 + SESSION_GAP_MS + 60_000);
    expect(soon).toBe(seen);
    const later = startVisit(seen, T0 + 2 * SESSION_GAP_MS);
    expect(isNewStory(later, 'best', 3)).toBe(false);
  });

  it('drops the mark once the story is opened', () => {
    const s = recordOpening(secondVisit([1]), story(3));
    expect(isNewStory(s, 'best', 3)).toBe(false);
  });

  it('tracks each list separately', () => {
    const s = secondVisit([1]);
    expect(isNewStory(s, 'ask', 3)).toBe(false);
  });

  it('remembers ids from visits before the last one', () => {
    const second = markSeen(secondVisit([1]), 'best', [2]);
    const third = startVisit(second, T0 + 2 * SESSION_GAP_MS);
    expect(isNewStory(third, 'best', 1)).toBe(false);
    expect(isNewStory(third, 'best', 2)).toBe(false);
  });

  it('limits the remembered ids, keeping the latest', () => {
    const old = Array.from({ length: MAX_SEEN_PER_LIST }, (_, i) => i + 1);
    const second = markSeen(secondVisit(old), 'best', [5000]);
    const third = startVisit(second, T0 + 2 * SESSION_GAP_MS);
    expect(third.lists.best.earlier).toHaveLength(MAX_SEEN_PER_LIST);
    expect(third.lists.best.earlier[0]).toBe(5000);
  });

  it('returns the same state when nothing was added', () => {
    const s = markSeen(initialHistory(), 'best', [1, 2]);
    expect(markSeen(s, 'best', [2, 1])).toBe(s);
  });
});

describe('opened stories', () => {
  it('replaces the entry on a second opening', () => {
    const s = recordOpening(recordOpening(initialHistory(), story(1, T0, 2)), story(1, T0 + 1, 9));
    expect(s.opened[1]).toMatchObject({ openedAt: T0 + 1, descendants: 9 });
    expect(Object.keys(s.opened)).toHaveLength(1);
  });

  it('keeps only the latest opened stories', () => {
    let s = initialHistory();
    for (let i = 0; i < MAX_OPENED; i++) s = recordOpening(s, story(i + 1, T0 + i));
    // Opening the oldest again makes it recent, so the next oldest goes.
    s = recordOpening(s, story(1, T0 + MAX_OPENED));
    s = recordOpening(s, story(9999, T0 + MAX_OPENED + 1));
    expect(Object.keys(s.opened)).toHaveLength(MAX_OPENED);
    expect(s.opened[1]).toBeDefined();
    expect(s.opened[9999]).toBeDefined();
    expect(s.opened[2]).toBeUndefined();
  });
});

describe('comments', () => {
  it('counts only growth', () => {
    expect(addedComments(story(1, T0, 5), 8)).toBe(3);
    expect(addedComments(story(1, T0, 5), 5)).toBe(0);
    expect(addedComments(story(1, T0, 5), 2)).toBe(0);
    expect(addedComments(story(1, T0, 5), undefined)).toBe(0);
    expect(addedComments(undefined, 8)).toBe(0);
  });

  it('marks comments posted after the last opening', () => {
    expect(isNewComment(T0 / 1000 + 1, T0)).toBe(true);
    expect(isNewComment(T0 / 1000 - 1, T0)).toBe(false);
    expect(isNewComment(T0 / 1000 + 1, undefined)).toBe(false);
  });
});
