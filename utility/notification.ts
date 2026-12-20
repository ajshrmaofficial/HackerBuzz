import * as Notifications from "expo-notifications";
import { Alert, Linking, Platform } from "react-native";
import type { Channel, Planned } from "./notifications/planner";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

// Local notifications only: no push token, no EAS projectId, no server.

const CHANNELS: readonly (readonly [Channel, string])[] = [
  ["digest", "Daily digest"],
  ["nudge", "Reading reminders"],
  ["streak", "Streak reminders"],
  ["bookmark", "Bookmark reminders"],
];

/**
 * Android 8+ needs channels, and on Android 13+ the permission prompt only
 * appears once at least one channel exists, so this must run before asking.
 */
export async function setupChannels() {
  if (Platform.OS !== "android") return;
  for (const [id, name] of CHANNELS) {
    await Notifications.setNotificationChannelAsync(id, {
      name,
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
}

type PermissionState = "granted" | "denied" | "undetermined";

function toState(p: Notifications.NotificationPermissionsStatus): PermissionState {
  // On iOS read ios.status as well: PROVISIONAL counts as allowed.
  if (p.granted || p.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) return "granted";
  return p.canAskAgain && p.status === "undetermined" ? "undetermined" : "denied";
}

export async function getPermissionState(): Promise<PermissionState> {
  return toState(await Notifications.getPermissionsAsync());
}

async function requestPermission(): Promise<boolean> {
  await setupChannels();
  const res = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: false, allowSound: false },
  });
  return toState(res) === "granted";
}

/**
 * Ask for permission with a short explanation first (never a cold system prompt).
 * Resolves true if notifications end up allowed. If the user previously denied,
 * offers a link to system settings instead of nagging.
 */
export async function ensurePermission(explainer: { title: string; message: string }): Promise<boolean> {
  const state = await getPermissionState();
  if (state === "granted") return true;

  if (state === "denied") {
    Alert.alert(
      "Notifications are off",
      "Turn them on for HackerBuzz in your system settings to use this.",
      [
        { text: "Not now", style: "cancel" },
        { text: "Open settings", onPress: () => Linking.openSettings() },
      ],
    );
    return false;
  }

  return new Promise<boolean>(resolve => {
    Alert.alert(explainer.title, explainer.message, [
      { text: "Not now", style: "cancel", onPress: () => resolve(false) },
      { text: "Continue", onPress: () => requestPermission().then(resolve, () => resolve(false)) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

/**
 * Replace everything scheduled with `plan`. Returns false (and schedules
 * nothing) if the user hasn't allowed notifications.
 */
export async function applyPlan(plan: Planned[]): Promise<boolean> {
  if ((await getPermissionState()) !== "granted") return false;
  await setupChannels();

  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const p of plan) {
    await Notifications.scheduleNotificationAsync({
      identifier: p.id,
      content: { title: p.title, body: p.body, data: p.data ?? {} },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: p.fireAt,
        channelId: p.channel, // Android only
      },
    });
  }

  if (__DEV__) {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    console.log(
      `[notifications] ${scheduled.length} scheduled:`,
      plan.map(p => `${p.id} @ ${p.fireAt.toString()}`),
    );
  }
  return true;
}
