import { describe, expect, it } from '@jest/globals';
import { countNewIds, isItemQueryKey, pillText } from './feed';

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

describe('pillText', () => {
  it('counts the new stories on newest-first lists', () => {
    expect(pillText('newstories', 5).text).toBe('↑ 5 new stories');
    expect(pillText('jobstories', 1).text).toBe('↑ 1 new story');
  });

  it('only offers a refresh on ranked lists', () => {
    for (const list of ['beststories', 'topstories', 'askstories', 'showstories']) {
      expect(pillText(list, 5)).toEqual({ text: '↻ Refresh list', accessibilityLabel: 'Refresh list' });
    }
  });
});

describe('isItemQueryKey', () => {
  it('tells stories apart from story lists', () => {
    expect(isItemQueryKey([42])).toBe(true);
    expect(isItemQueryKey(['topstories'])).toBe(false);
  });
});
