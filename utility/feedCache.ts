/**
 * Decides what is saved for an instant open. Pure: no React Native imports.
 *
 * Saved: each story list (all its ids, so new stories can still be counted) and
 * the stories near the top of each list. Comments are never saved.
 */
import type { PersistedClient } from "@tanstack/react-query-persist-client";
import { STORY_LISTS } from "./definitions";
import { isItemQueryKey } from "./feed";

export const CACHE_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
export const STORIES_PER_LIST = 50;

type SavedQuery = PersistedClient["clientState"]["queries"][number];

const isStoryList = (q: SavedQuery) =>
  (STORY_LISTS as readonly unknown[]).includes(q.queryKey[0]) && Array.isArray(q.state.data);

/**
 * A cheap first filter, run on every cache change. Unlike the library default it
 * keeps data whose latest refetch failed, so being offline can't erase the feed.
 */
export function isWorthSaving(query: { state: { data?: unknown } }): boolean {
  const data = query.state.data as { type?: string } | null | undefined;
  return data !== undefined && data?.type !== "comment";
}

export function trimFeedCache(client: PersistedClient, now: number): PersistedClient {
  const recent = client.clientState.queries.filter(
    q => q.state.data !== undefined && now - q.state.dataUpdatedAt <= CACHE_MAX_AGE_MS,
  );
  const lists = recent.filter(isStoryList);
  const wanted = new Set(lists.flatMap(q => (q.state.data as number[]).slice(0, STORIES_PER_LIST)));
  const stories = recent.filter(q => isItemQueryKey(q.queryKey) && wanted.has(q.queryKey[0] as number));

  return {
    ...client,
    clientState: {
      mutations: [],
      queries: [...lists, ...stories].map(q => ({
        ...q,
        // Saved data is good data: don't bring back a failed or half-finished fetch.
        state: {
          ...q.state,
          status: "success" as const,
          fetchStatus: "idle" as const,
          error: null,
          fetchFailureCount: 0,
          fetchFailureReason: null,
        },
      })),
    },
  };
}
