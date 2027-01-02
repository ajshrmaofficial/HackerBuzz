import { ReactNode, useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";
import { useTheme } from "@/theme/context";

/** How far a panel slides out. */
const PANEL_WIDTH = 84;
/** The finger moves this many times as far as the row (it feels weighted). */
const FRICTION = 2;
/** Let go with the row pulled out this far and the action runs. */
const TRIGGER = PANEL_WIDTH / 2;
/** Sideways travel before a swipe starts. */
const START_X = 20;
/**
 * Up or down travel that cancels a swipe before it starts, so the list scrolls instead.
 * Without this a diagonal fling drifts sideways, starts a swipe and the list stops scrolling.
 */
const CANCEL_Y = 12;

type SwipeRowProps = {
  children: ReactNode;
  /** Shown while swiping right. */
  rightLabel: string;
  /** Shown while swiping left. */
  leftLabel: string;
  onSwipeRight: () => void;
  onSwipeLeft: () => void;
  /** FlashList reuses rows: when this changes the row snaps shut at once. */
  resetKey: number;
};

/**
 * A row that can be swiped sideways to run an action, then springs back.
 * Only a mostly horizontal drag starts a swipe; anything else belongs to the list.
 */
export default function SwipeRow({
  children,
  rightLabel,
  leftLabel,
  onSwipeRight,
  onSwipeLeft,
  resetKey,
}: SwipeRowProps) {
  const { colors } = useTheme();
  const translateX = useSharedValue(0);

  // Latest callbacks, so the gesture below never needs to be rebuilt
  const handlers = useRef({ onSwipeRight, onSwipeLeft });
  handlers.current = { onSwipeRight, onSwipeLeft };
  const run = useCallback((direction: "right" | "left") => {
    if (direction === "right") handlers.current.onSwipeRight();
    else handlers.current.onSwipeLeft();
  }, []);

  useLayoutEffect(() => {
    cancelAnimation(translateX);
    translateX.value = 0;
  }, [resetKey, translateX]);

  const config = useMemo(
    () => ({
      activeOffsetX: [-START_X, START_X] as [number, number],
      failOffsetY: [-CANCEL_Y, CANCEL_Y] as [number, number],
      onUpdate: (event: { translationX: number }) => {
        "worklet";
        const moved = event.translationX / FRICTION;
        translateX.value = Math.max(-PANEL_WIDTH, Math.min(PANEL_WIDTH, moved));
      },
      onDeactivate: (event: { canceled: boolean }) => {
        "worklet";
        const pulled = translateX.value;
        if (!event.canceled && Math.abs(pulled) >= TRIGGER) {
          scheduleOnRN(run, pulled > 0 ? "right" : "left");
        }
        translateX.value = withTiming(0, { duration: 180 });
      },
    }),
    [run, translateX],
  );
  const pan = usePanGesture(config);

  const rowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: translateX.value }] }));
  // Panels stay invisible at rest, so they never peek out around the card
  const rightPanelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [0, 1], [0, 1], "clamp"),
  }));
  const leftPanelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [-1, 0], [1, 0], "clamp"),
  }));

  const panel = (label: string) => (
    <View style={[styles.panel, { backgroundColor: colors.link }]}>
      <Text style={[styles.panelText, { color: colors.primary }]}>{label}</Text>
    </View>
  );

  return (
    <View style={styles.clip}>
      <Animated.View style={[styles.side, styles.sideRight, rightPanelStyle]} pointerEvents="none">
        {panel(rightLabel)}
      </Animated.View>
      <Animated.View style={[styles.side, styles.sideLeft, leftPanelStyle]} pointerEvents="none">
        {panel(leftLabel)}
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={rowStyle}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: "hidden",
  },
  side: {
    ...StyleSheet.absoluteFill,
    flexDirection: "row",
  },
  // Swiping right pulls the row to the right and uncovers this panel on the left
  sideRight: {
    justifyContent: "flex-start",
  },
  sideLeft: {
    justifyContent: "flex-end",
  },
  // Same vertical margin as the tile, so the panel is as tall as the card
  panel: {
    width: PANEL_WIDTH,
    marginVertical: 5,
    marginHorizontal: 5,
    borderRadius: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  panelText: {
    fontSize: 12,
    fontWeight: "700",
  },
});
