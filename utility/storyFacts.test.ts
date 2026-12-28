import { describe, expect, it } from '@jest/globals';
import {
  HOT_MAX_AGE_HOURS,
  HOT_MIN_COMMENTS,
  HOT_MIN_SCORE,
  ageLabel,
  domainOf,
  isHot,
  shareContent,
} from './storyFacts';

const NOW = 1_700_000_000_000;
const secondsAgo = (s: number) => Math.floor(NOW / 1000) - s;
const HOUR = 3600;

describe('domainOf', () => {
  it('returns the host without www', () => {
    expect(domainOf('https://www.github.com/a/b?c=1#d')).toBe('github.com');
  });
  it('keeps real subdomains and lowercases', () => {
    expect(domainOf('http://Blog.Example.COM/post')).toBe('blog.example.com');
  });
  it('drops port and credentials', () => {
    expect(domainOf('https://user:pw@example.com:8080/x')).toBe('example.com');
  });
  it('handles a bare host followed by a query', () => {
    expect(domainOf('https://example.com?x=1')).toBe('example.com');
  });
  it('is undefined for missing or unusable input', () => {
    expect(domainOf(undefined)).toBeUndefined();
    expect(domainOf('')).toBeUndefined();
    expect(domainOf('not a url')).toBeUndefined();
  });
});

describe('ageLabel', () => {
  it('uses the largest sensible unit', () => {
    expect(ageLabel(secondsAgo(10), NOW)).toBe('now');
    expect(ageLabel(secondsAgo(5 * 60), NOW)).toBe('5m');
    expect(ageLabel(secondsAgo(3 * HOUR), NOW)).toBe('3h');
    expect(ageLabel(secondsAgo(2 * 24 * HOUR), NOW)).toBe('2d');
    expect(ageLabel(secondsAgo(65 * 24 * HOUR), NOW)).toBe('2mo');
    expect(ageLabel(secondsAgo(800 * 24 * HOUR), NOW)).toBe('2y');
  });
  it('is empty when the time is missing', () => {
    expect(ageLabel(undefined, NOW)).toBe('');
    expect(ageLabel(NaN, NOW)).toBe('');
  });
  it('never goes negative when the clock is behind', () => {
    expect(ageLabel(secondsAgo(-500), NOW)).toBe('now');
  });
});

describe('isHot', () => {
  it('needs a young story and a high score', () => {
    expect(isHot({ time: secondsAgo(HOUR), score: HOT_MIN_SCORE }, NOW)).toBe(true);
    expect(isHot({ time: secondsAgo(HOUR), score: HOT_MIN_SCORE - 1 }, NOW)).toBe(false);
  });
  it('or many comments', () => {
    expect(isHot({ time: secondsAgo(HOUR), score: 1, descendants: HOT_MIN_COMMENTS }, NOW)).toBe(true);
    expect(isHot({ time: secondsAgo(HOUR), score: 1, descendants: HOT_MIN_COMMENTS - 1 }, NOW)).toBe(false);
  });
  it('is not hot once it is old', () => {
    expect(isHot({ time: secondsAgo(HOT_MAX_AGE_HOURS * HOUR), score: 999 }, NOW)).toBe(false);
    expect(isHot({ time: secondsAgo(HOT_MAX_AGE_HOURS * HOUR - 60), score: 999 }, NOW)).toBe(true);
  });
  it('copes with jobs that have no score or comments', () => {
    expect(isHot({ time: secondsAgo(HOUR) }, NOW)).toBe(false);
  });
});

describe('shareContent', () => {
  it('includes article and discussion links', () => {
    expect(shareContent({ id: 7, title: 'T', url: 'https://a.com' })).toEqual({
      title: 'T',
      message: 'T\n\nArticle: https://a.com\n\nDiscussion: https://news.ycombinator.com/item?id=7',
    });
  });
  it('shares only the discussion for text posts', () => {
    expect(shareContent({ id: 7, title: 'T' }).message).toBe('T\n\nhttps://news.ycombinator.com/item?id=7');
  });
  it('never prints "undefined"', () => {
    expect(shareContent({ id: 7 }).message).not.toContain('undefined');
  });
});
