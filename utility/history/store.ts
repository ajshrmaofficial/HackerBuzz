import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import type { HN_ITEM_TYPE } from "../definitions";
import {
  HistoryState,
  initialHistory,
  isNewStory,
  markSeen,
  recordOpening,
  startVisit,
} from "./history";

const KEY = "history.v1";

let current: HistoryState = initialHistory();
let loadPromise: Promise<void> | null = null;
// Writes run one at a time, so an older state can't land on top of a newer one.
let writes: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();

const emit = () => listeners.forEach(l => l());

export function ensureLoaded(): Promise<void> {
  loadPromise ??= (async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) current = { ...initialHistory(), ...(JSON.parse(raw) as Partial<HistoryState>) };
    } catch (e) {
      console.warn("[history] failed to load", e);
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

function save() {
  writes = writes
    .then(() => AsyncStorage.setItem(KEY, JSON.stringify(current)))
    .catch(e => console.warn("[history] failed to save", e));
  return writes;
}

/** Apply a change once the saved history is in. Resolves when it is written. */
async function change(fn: (s: HistoryState) => HistoryState) {
  await ensureLoaded();
  const next = fn(current);
  if (next === current) return;
  current = next;
  emit();
  await save();
}

// ------------------------------------------------------------------ actions

/** The app came to the foreground. */
export const beginVisit = () => change(s => startVisit(s, Date.now()));

export const seeStories = (list: string, ids: readonly number[]) => change(s => markSeen(s, list, ids));

/**
 * Record that a discussion was opened. Resolves to the time it was opened
 * before this, if it was.
 */
export async function openDiscussion(story: HN_ITEM_TYPE): Promise<number | undefined> {
  let previous: number | undefined;
  await change(s => {
    previous = s.opened[story.id]?.openedAt;
    return recordOpening(s, {
      id: story.id,
      title: story.title ?? "",
      openedAt: Date.now(),
      descendants: story.descendants ?? 0,
    });
  });
  return previous;
}

// -------------------------------------------------------------------- hooks

export function useOpenedStory(id: number) {
  const get = () => current.opened[id];
  return useSyncExternalStore(subscribe, get, get);
}

export function useIsNewStory(list: string | undefined, id: number) {
  const get = () => list != null && isNewStory(current, list, id);
  return useSyncExternalStore(subscribe, get, get);
}
