/**
 * Pure helpers for what a story tile shows. No React Native imports on purpose.
 */

/** A story counts as hot while it is younger than this... */
export const HOT_MAX_AGE_HOURS = 12;
/** ...and has at least this many points... */
export const HOT_MIN_SCORE = 150;
/** ...or at least this many comments. */
export const HOT_MIN_COMMENTS = 100;

const HOUR_MS = 60 * 60 * 1000;

/** "github.com" for "https://www.github.com/a/b?c". Undefined when there is no usable URL. */
export function domainOf(url?: string): string | undefined {
  if (!url) return undefined;
  const match = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i.exec(url.trim());
  if (!match) return undefined;
  const host = match[1]
    .replace(/^.*@/, "") // user:pass@
    .replace(/:\d+$/, "") // :8080
    .toLowerCase()
    .replace(/^www\./, "");
  return host || undefined;
}

/** "now", "5m", "3h", "2d", "6mo", "2y" for a unix time in seconds. Empty when the time is missing. */
export function ageLabel(timeSeconds: number | undefined, nowMs: number): string {
  if (timeSeconds == null || !Number.isFinite(timeSeconds)) return "";
  const minutes = Math.floor((nowMs - timeSeconds * 1000) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;
  if (days < 365) return `${Math.floor(days / 30)}mo`;
  return `${Math.floor(days / 365)}y`;
}

type HotInput = { time: number; score?: number; descendants?: number };

/** Young story with a fast-moving discussion. */
export function isHot(story: HotInput, nowMs: number): boolean {
  const ageMs = nowMs - story.time * 1000;
  if (ageMs >= HOT_MAX_AGE_HOURS * HOUR_MS) return false;
  return (story.score ?? 0) >= HOT_MIN_SCORE || (story.descendants ?? 0) >= HOT_MIN_COMMENTS;
}

type ShareInput = { id: number; title?: string; url?: string };

/** The text and title handed to the share sheet. */
export function shareContent(story: ShareInput): { message: string; title: string } {
  const title = story.title ?? "";
  const hnUrl = `https://news.ycombinator.com/item?id=${story.id}`;
  const message = story.url
    ? `${title}\n\nArticle: ${story.url}\n\nDiscussion: ${hnUrl}`
    : `${title}\n\n${hnUrl}`;
  return { message, title };
}
