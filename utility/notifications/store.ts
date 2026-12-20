import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { fetch as fetchHN } from "../HN_Firebase";
import type { HN_ITEM_TYPE } from "../definitions";
import { applyPlan } from "../notification";
import {
  NotifState,
  initialState,
  pendingFromPlan,
  planNotifications,
  recordActivity,
  recordSession,
  refillFreezes,
  settleReminders,
} from "./planner";

const KEY = "notifState.v1";
const CACHE_MAX_AGE_MS = 15 * 60_000;

let current: NotifState = initialState();
let loadPromise: Promise<void> | null = null;
// Every mutation + reschedule runs through this chain, so a foreground event
// and an activity event can never interleave their cancel-all / schedule steps.
let queue: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();

const emit = () => listeners.forEach(l => l());

export function ensureLoaded(): Promise<void> {
  loadPromise ??= (async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<NotifState>;
        const def = initialState();
        current = {
          ...def,
          ...saved,
          digest: { ...def.digest, ...saved.digest },
          prefs: { ...def.prefs, ...saved.prefs },
        };
      }
    } catch (e) {
      console.warn("[notifications] failed to load state", e);
    }
    emit();
  })();
  return loadPromise;
}

export const getState = () => current;

export function subscribe(listener: () => void) {
  listeners.add(listener);
  void ensureLoaded();
  return () => {
    listeners.delete(listener);
  };
}

/** Reactive view of the notification state for UI. */
export const useNotifState = () => useSyncExternalStore(subscribe, getState, getState);

/**
 * Apply a change, then rebuild the whole schedule from the new state.
 * Serialised; safe to call from anywhere, as often as you like.
 */
export function update(fn: (s: NotifState, now: Date) => NotifState): Promise<NotifState> {
  const run = queue.then(async () => {
    await ensureLoaded();
    const now = new Date();
    let next = fn(refillFreezes(settleReminders(current, now), now), now);

    const plan = planNotifications(next, now);
    let scheduled = false;
    try {
      scheduled = await applyPlan(plan);
    } catch (e) {
      console.warn("[notifications] failed to schedule", e);
    }
    // Only count reminders that were really handed to the OS.
    next = { ...next, pending: scheduled ? pendingFromPlan(plan) : [] };

    current = next;
    emit();
    try {
      await AsyncStorage.setItem(KEY, JSON.stringify(next));
    } catch (e) {
      console.warn("[notifications] failed to save state", e);
    }
    return next;
  });
  queue = run.catch(() => undefined);
  return run;
}

// ------------------------------------------------------------------ actions

/** App came to the foreground: record the session, then refresh cached titles. */
export async function onForeground() {
  await update((s, now) => recordSession(s, now.getTime()));
  await refreshStoryCache();
}

/** The user did something that counts for the streak (opened a story). */
export function onStoryRead(storyId?: number) {
  return update((s, now) => {
    const next = recordActivity(s, now);
    if (storyId == null) return next;
    return { ...next, bookmarks: next.bookmarks.map(b => (b.id === storyId ? { ...b, unread: false } : b)) };
  });
}

export function setDigest(patch: Partial<NotifState["digest"]>) {
  return update(s => {
    const categoryChanged = patch.category != null && patch.category !== s.digest.category;
    return {
      ...s,
      digest: { ...s.digest, ...patch },
      // Titles cached for the other category would be wrong.
      ...(categoryChanged ? { cachedStories: [], cachedAt: null } : null),
    };
  }).then(async next => {
    if (next.digest.enabled && next.cachedAt == null) await refreshStoryCache(true);
    return next;
  });
}

export function setPref(key: keyof NotifState["prefs"], value: boolean) {
  return update(s => ({ ...s, prefs: { ...s.prefs, [key]: value } }));
}

export function markPermissionPrompted() {
  return update(s => ({ ...s, permissionPrompted: true }));
}

/** Mirror the bookmark id set into reminder metadata (title, savedAt, unread...). */
export function syncBookmarks(ids: number[]) {
  const wanted = new Set(ids);
  const known = new Set(getState().bookmarks.map(b => b.id));
  const unchanged = known.size === wanted.size && [...wanted].every(id => known.has(id));
  if (unchanged) return Promise.resolve(getState());

  return update((s, now) => {
    const kept = s.bookmarks.filter(b => wanted.has(b.id));
    const have = new Set(kept.map(b => b.id));
    const added = ids
      .filter(id => !have.has(id))
      .map(id => ({ id, title: "", savedAt: now.getTime(), unread: true, reminders: 0 }));
    return { ...s, bookmarks: [...kept, ...added] };
  });
}

/** Fill in titles for bookmarks we haven't seen a title for yet. */
export async function fillBookmarkTitles(fetchTitle: (id: number) => Promise<string | undefined>) {
  const missing = getState().bookmarks.filter(b => !b.title);
  if (missing.length === 0) return;
  const titles = new Map<number, string>();
  await Promise.all(
    missing.map(async b => {
      try {
        const t = await fetchTitle(b.id);
        if (t) titles.set(b.id, t);
      } catch {
        // Offline: try again on the next foreground.
      }
    }),
  );
  if (titles.size === 0) return;
  await update(s => ({
    ...s,
    bookmarks: s.bookmarks.map(b => (titles.has(b.id) ? { ...b, title: titles.get(b.id)! } : b)),
  }));
}

/**
 * Cache the current top story title(s) for the digest. Titles in scheduled
 * notifications are hooks, not live news: the story is fetched fresh on tap.
 */
export async function refreshStoryCache(force = false) {
  const s = getState();
  if (!force && (!s.digest.enabled || (s.cachedAt != null && Date.now() - s.cachedAt < CACHE_MAX_AGE_MS))) return;
  try {
    const listType = s.digest.category === "best" ? "beststories" : "topstories";
    const ids: number[] = (await fetchHN(listType)) ?? [];
    const stories: { id: number; title: string }[] = [];
    for (const id of ids.slice(0, 5)) {
      const item: HN_ITEM_TYPE | null = await fetchHN("item", id);
      if (item?.title && !item.dead && !item.deleted) stories.push({ id: item.id, title: item.title });
      if (stories.length >= 3) break;
    }
    if (stories.length === 0) return;
    await update(prev =>
      // The user may have switched category while we were fetching.
      prev.digest.category === s.digest.category
        ? { ...prev, cachedStories: stories, cachedAt: Date.now() }
        : prev,
    );
  } catch {
    // Offline: keep whatever is cached; planner falls back to generic copy.
  }
}
