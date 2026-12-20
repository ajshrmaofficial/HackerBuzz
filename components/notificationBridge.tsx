import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useRouter } from "expo-router";
import * as Notifications from "expo-notifications";
import { useQueryClient } from "@tanstack/react-query";
import { useBookmarks } from "@/utility/bookmarkContext";
import { fetch } from "@/utility/HN_Firebase";
import type { HN_ITEM_TYPE } from "@/utility/definitions";
import { ensurePermission, getPermissionState, setupChannels } from "@/utility/notification";
import {
  ensureLoaded,
  fillBookmarkTitles,
  getState,
  markPermissionPrompted,
  onForeground,
  syncBookmarks,
  update,
} from "@/utility/notifications/store";

const SESSIONS_BEFORE_PROMPT = 3;

/** Headless: keeps the local notification schedule in step with the app. */
export default function NotificationBridge() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { bookmarks, isLoaded } = useBookmarks();

  // Share the cache with story tiles (same query key) so taps rarely hit the network.
  const fetchItem = useCallback(
    (id: number) =>
      queryClient.fetchQuery({
        queryKey: [id],
        queryFn: () => fetch("item", id.toString()),
        staleTime: 5 * 60 * 1000,
      }) as Promise<HN_ITEM_TYPE | null>,
    [queryClient],
  );
  const fetchTitle = useCallback(async (id: number) => (await fetchItem(id))?.title, [fetchItem]);

  // Rebuild the schedule whenever the app comes to the foreground.
  useEffect(() => {
    const run = async () => {
      try {
        await setupChannels(); // must exist before the Android 13 permission prompt
        await onForeground();
        await fillBookmarkTitles(fetchTitle);
        await maybeAskForPermission();
      } catch (e) {
        console.warn("[notifications] foreground handling failed", e);
      }
    };
    void run();
    const sub = AppState.addEventListener("change", state => {
      if (state === "active") void run();
    });
    return () => sub.remove();
  }, [fetchTitle]);

  // Mirror bookmark changes into reminder metadata.
  useEffect(() => {
    if (!isLoaded) return; // the set is empty until storage has been read
    syncBookmarks([...bookmarks])
      .then(() => fillBookmarkTitles(fetchTitle))
      .catch(e => console.warn("[notifications] bookmark sync failed", e));
  }, [bookmarks, isLoaded, fetchTitle]);

  // Tap on a notification: fetch the live story now (the notification text is only a hook).
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!response) return;
    const key = `${response.notification.request.identifier}:${response.notification.date}`;
    if (handled.current === key) return;
    handled.current = key;
    if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;

    const storyId = response.notification.request.content.data?.storyId;
    if (typeof storyId !== "number") return; // generic notifications just open the app
    fetchItem(storyId)
      .then(item => {
        if (item) router.push({ pathname: "/comments", params: { postData: JSON.stringify(item) } });
      })
      .catch(e => console.warn("[notifications] failed to open story from notification", e));
  }, [response, fetchItem, router]);

  return null;
}

/** After a few sessions, once: explain, then ask. Never on first launch. */
async function maybeAskForPermission() {
  await ensureLoaded();
  const s = getState();
  if (s.permissionPrompted || s.opens.length < SESSIONS_BEFORE_PROMPT) return;
  if ((await getPermissionState()) !== "undetermined") return;

  await markPermissionPrompted(); // whatever the answer, never ask again
  const allowed = await ensurePermission({
    title: "Want a nudge now and then?",
    message:
      "HackerBuzz can send the occasional reminder: a daily digest if you turn it on, " +
      "bookmarks you haven't read yet, and a heads-up before a reading streak ends. " +
      "Everything stays on your device, and you can change this any time in Settings.",
  });
  if (allowed) await update(s => s); // permission just changed, so schedule now
}
