import React from "react";
import { StyleSheet, Switch, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/context";
import { ensurePermission } from "@/utility/notification";
import { currentStreak, QUIET_END_HOUR, QUIET_START_HOUR } from "@/utility/notifications/planner";
import { setDigest, setPref, useNotifState } from "@/utility/notifications/store";

const STEP_MINUTES = 30;

const formatTime = (hour: number, minute: number) =>
  new Date(2000, 0, 1, hour, minute).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function Row({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, { backgroundColor: colors.buttonBg, borderColor: colors.border }]}>
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, { color: colors.text }]}>{label}</Text>
        {hint ? <Text style={[styles.rowHint, { color: colors.textSecondary }]}>{hint}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </View>
  );
}

export default function NotificationSettings() {
  const { colors } = useTheme();
  const s = useNotifState();
  const streak = currentStreak(s);

  const askFirst = (what: string) =>
    ensurePermission({
      title: "Allow notifications?",
      message: `HackerBuzz needs permission to send ${what}. Everything is scheduled on your device, and nothing leaves it.`,
    });

  const toggleDigest = async (on: boolean) => {
    if (on && !(await askFirst("your daily digest"))) return;
    await setDigest({ enabled: on });
  };

  const togglePref = async (key: "nudge" | "streak" | "bookmark", on: boolean, what: string) => {
    if (on) await askFirst(what); // preference is kept either way; this just surfaces the permission
    await setPref(key, on);
  };

  const stepTime = (direction: 1 | -1) => {
    const total = s.digest.hour * 60 + s.digest.minute + direction * STEP_MINUTES;
    const wrapped = (total + 24 * 60) % (24 * 60);
    return setDigest({ hour: Math.floor(wrapped / 60), minute: wrapped % 60 });
  };

  const chip = (active: boolean) => [
    styles.chip,
    { backgroundColor: colors.buttonBg, borderColor: active ? colors.link : colors.border },
    active ? { borderWidth: 2 } : null,
  ];

  return (
    <View>
      <Text style={[styles.streak, { color: colors.text }]}>
        {streak > 0 ? `🔥 ${streak}-day streak` : "No streak yet. Read a story to start one."}
      </Text>

      <Row
        label="Daily digest"
        hint="One notification a day at the time you choose."
        value={s.digest.enabled}
        onChange={toggleDigest}
      />

      {s.digest.enabled && (
        <View style={styles.digestOptions}>
          <View style={styles.chipRow}>
            {(["top", "best"] as const).map(category => (
              <TouchableOpacity
                key={category}
                style={chip(s.digest.category === category)}
                onPress={() => setDigest({ category })}
              >
                <Text style={{ color: colors.text }}>{category === "top" ? "Top stories" : "Best stories"}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.timeRow}>
            <TouchableOpacity onPress={() => stepTime(-1)} accessibilityLabel="Earlier">
              <Ionicons name="remove-circle-outline" size={30} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.time, { color: colors.text }]}>{formatTime(s.digest.hour, s.digest.minute)}</Text>
            <TouchableOpacity onPress={() => stepTime(1)} accessibilityLabel="Later">
              <Ionicons name="add-circle-outline" size={30} color={colors.text} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      <Row
        label="Reading reminders"
        hint="A nudge if you've been away for a few days, around the time you usually read."
        value={s.prefs.nudge}
        onChange={v => togglePref("nudge", v, "reading reminders")}
      />
      <Row
        label="Streak reminders"
        hint="A heads-up in the evening when a streak of 3+ days is about to end."
        value={s.prefs.streak}
        onChange={v => togglePref("streak", v, "streak reminders")}
      />
      <Row
        label="Bookmark reminders"
        hint="A gentle reminder about a saved story you haven't read."
        value={s.prefs.bookmark}
        onChange={v => togglePref("bookmark", v, "bookmark reminders")}
      />

      <Text style={[styles.footnote, { color: colors.textSecondary }]}>
        {`Quiet hours: nothing is sent before ${formatTime(QUIET_START_HOUR, 0)} or after ${formatTime(QUIET_END_HOUR, 59)}, except the digest time you pick. On Android you can also mute each type in system settings.`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  streak: { fontSize: 16, fontWeight: "500", marginBottom: 12 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 15,
    marginVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  rowText: { flex: 1, paddingRight: 12 },
  rowLabel: { fontSize: 16, fontWeight: "500" },
  rowHint: { fontSize: 13, marginTop: 4 },
  digestOptions: { marginVertical: 6 },
  chipRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, borderWidth: 1 },
  timeRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 20 },
  time: { fontSize: 22, fontWeight: "600", minWidth: 110, textAlign: "center" },
  footnote: { fontSize: 12, marginTop: 10 },
});
