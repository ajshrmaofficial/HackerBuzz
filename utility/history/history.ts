/**
 * What the reader has opened and seen. Pure: no React Native imports.
 */
import { SESSION_GAP_MS } from "../notifications/planner";

export const MAX_OPENED = 1000;
export const MAX_SEEN_PER_LIST = 1000;

export interface OpenedStory {
  id: number;
  title: string;
  /** Last time the discussion was opened (ms). */
  openedAt: number;
  /** Total comments at that time. */
  descendants: number;
}

export interface SeenList {
  /** Ids this list showed on earlier visits, latest first. */
  earlier: number[];
  /** Ids shown during this visit. They count as seen from the next one. */
  current: number[];
}

export interface HistoryState {
  opened: Record<number, OpenedStory>;
  /** Keyed by list name, such as `beststories`. */
  lists: Record<string, SeenList>;
  visitStartedAt: number;
}

export function initialHistory(): HistoryState {
  return { opened: {}, lists: {}, visitStartedAt: 0 };
}

/** `first` followed by the ids only in `rest`, limited in length. */
const merge = (first: readonly number[], rest: readonly number[]) =>
  [...new Set([...first, ...rest])].slice(0, MAX_SEEN_PER_LIST);

/** Start a new visit if it is time for one: what was on screen is now old. */
export function startVisit(s: HistoryState, now: number): HistoryState {
  if (now - s.visitStartedAt < SESSION_GAP_MS) return s;
  const lists = Object.fromEntries(
    Object.entries(s.lists).map(([name, list]) => [
      name,
      { earlier: merge(list.current, list.earlier), current: [] },
    ]),
  );
  return { ...s, lists, visitStartedAt: now };
}

/** A list is on screen with these ids. */
export function markSeen(s: HistoryState, name: string, ids: readonly number[]): HistoryState {
  const list = s.lists[name] ?? { earlier: [], current: [] };
  const have = new Set(list.current);
  if (ids.every(id => have.has(id))) return s;
  return { ...s, lists: { ...s.lists, [name]: { ...list, current: merge(ids, list.current) } } };
}

/**
 * Not in this list on any earlier visit, and not opened yet. Nothing is new on
 * the first visit to a list.
 */
export function isNewStory(s: HistoryState, name: string, id: number): boolean {
  const earlier = s.lists[name]?.earlier;
  if (!earlier?.length || s.opened[id]) return false;
  return !earlier.includes(id);
}

export function recordOpening(s: HistoryState, story: OpenedStory): HistoryState {
  const opened = { ...s.opened, [story.id]: story };
  const all = Object.values(opened);
  if (all.length > MAX_OPENED) {
    all.sort((a, b) => a.openedAt - b.openedAt);
    for (const old of all.slice(0, all.length - MAX_OPENED)) delete opened[old.id];
  }
  return { ...s, opened };
}

/** How many comments arrived since the story was opened. Never negative. */
export function addedComments(entry: OpenedStory | undefined, descendants: number | undefined): number {
  if (!entry || descendants == null) return 0;
  return Math.max(0, descendants - entry.descendants);
}

/** `time` is in seconds, as HN sends it; `since` is in ms, or absent on a first opening. */
export function isNewComment(time: number, since: number | undefined): boolean {
  return since != null && time * 1000 > since;
}
