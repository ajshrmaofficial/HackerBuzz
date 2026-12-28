import { describe, expect, it } from '@jest/globals';
import { orderBookmarks } from './bookmarkOrder';

describe('orderBookmarks', () => {
  it('puts unread first, then newest saved first', () => {
    const meta = [
      { id: 1, savedAt: 100, unread: false },
      { id: 2, savedAt: 200, unread: true },
      { id: 3, savedAt: 300, unread: false },
      { id: 4, savedAt: 50, unread: true },
    ];
    expect(orderBookmarks([1, 2, 3, 4], meta)).toEqual([2, 4, 3, 1]);
  });

  it('treats bookmarks without metadata as unread and oldest', () => {
    const meta = [{ id: 1, savedAt: 100, unread: true }];
    expect(orderBookmarks([9, 1], meta)).toEqual([1, 9]);
  });

  it('breaks ties by higher story id', () => {
    const meta = [
      { id: 5, savedAt: 100, unread: true },
      { id: 8, savedAt: 100, unread: true },
    ];
    expect(orderBookmarks([5, 8], meta)).toEqual([8, 5]);
  });

  it('does not change the input', () => {
    const ids = [3, 1, 2];
    orderBookmarks(ids, []);
    expect(ids).toEqual([3, 1, 2]);
  });
});
