import { describe, expect, it } from '@jest/globals';
import { countNewIds, isItemQueryKey } from './feed';

describe('countNewIds', () => {
  it('counts ids that are not on screen', () => {
    expect(countNewIds([1, 2, 3], [5, 4, 1, 2])).toBe(2);
  });

  it('ignores a change of order', () => {
    expect(countNewIds([1, 2, 3], [3, 1, 2])).toBe(0);
  });

  it('ignores stories that dropped off the list', () => {
    expect(countNewIds([1, 2, 3], [1])).toBe(0);
  });
});

describe('isItemQueryKey', () => {
  it('tells stories apart from story lists', () => {
    expect(isItemQueryKey([42])).toBe(true);
    expect(isItemQueryKey(['topstories'])).toBe(false);
  });
});
