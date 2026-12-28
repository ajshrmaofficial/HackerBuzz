import { HN_ITEM_TYPE } from "@/utility/definitions";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { ImperativeRouter, useRouter } from "expo-router";
import { useEffect, useLayoutEffect, useRef } from "react";
import Animated, { SharedValue, useAnimatedStyle } from "react-native-reanimated";
import ReanimatedSwipeable, { SwipeDirection, SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import * as Haptics from "expo-haptics";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useLayoutState } from "@shopify/flash-list";
import { useTheme } from "@/theme/context";
import { fetch } from "@/utility/HN_Firebase";
import { useQuery } from "@tanstack/react-query";
import { addedComments } from "@/utility/history/history";
import { useIsNewStory, useOpenedStory } from "@/utility/history/store";
import { useBookmarks } from "@/utility/bookmarkContext";
import { ageLabel, domainOf, isHot } from "@/utility/storyFacts";
import { shareStory } from "@/utility/shareStory";
import StoryTileSkeleton from "./storyTileSkeleton";

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 10,
    borderWidth: 1,
    borderColor: "black",
    margin: 5,
    borderRadius: 5,
  },
  flexRow: {  
    flexDirection: "row",
  },
  title: {
    fontSize: 15,
    fontWeight: "semibold",
  },
  subTitleDark: {
    fontSize: 10,
  },
  subTitleLight: {
    fontSize: 10,
  },
  url: {
    fontSize: 10,
    marginLeft: 5,
    flexShrink: 1,
  },
  statsRow: {
    flexDirection: "row",
    alignItems: "center",
    columnGap: 10,
  },
  // Out of the layout flow, so it can appear and disappear without changing the row's height
  bookmarkMark: {
    position: "absolute",
    right: 0,
    top: 0,
  },
  // Same vertical margin as the tile, so the panel is as tall as the card
  actionPanel: {
    width: 84,
    marginVertical: 5,
    marginHorizontal: 5,
    borderRadius: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  actionText: {
    fontSize: 12,
    fontWeight: "700",
  },
  misc: {
    fontSize: 10,
  },
  // No vertical padding: the badge must not change the row's height
  newBadge: {
    fontSize: 10,
    fontWeight: "700",
    paddingHorizontal: 4,
    borderRadius: 3,
    overflow: "hidden",
  },
});

/** Swipe panel. Invisible until the row moves, so it never peeks out around the card at rest. */
const ActionPanel = ({ label, progress, background, color }: {
  label: string;
  progress: SharedValue<number>;
  background: string;
  color: string;
}) => {
  const visibility = useAnimatedStyle(() => ({ opacity: progress.value > 0 ? 1 : 0 }));
  return (
    <Animated.View style={[styles.actionPanel, { backgroundColor: background }, visibility]}>
      <Text style={[styles.actionText, { color }]}>{label}</Text>
    </Animated.View>
  );
};

const openStory = async (story: HN_ITEM_TYPE, router:  ImperativeRouter) => {
  router.push({pathname: '/comments', params: {postData: JSON.stringify(story)}});
}

type StoryTileProps = {
  id: number;
  /** The list this tile is in. NEW badges only show inside a list. */
  list?: string;
  /** Fade the tile, for stories already read. */
  dimmed?: boolean;
};

const StoryTile = ({ id, list, dimmed }: StoryTileProps) => {
  const { colors } = useTheme();
  const router = useRouter();
  const opened = useOpenedStory(id);
  const isNew = useIsNewStory(list, id);
  const { addBookmark, removeBookmark, checkIsBookmark } = useBookmarks();
  const isBookmarked = checkIsBookmark(id);

  // FlashList reuses rows: a row that gets another story must not stay half open.
  const swipeRef = useRef<SwipeableMethods>(null);
  useEffect(() => {
    swipeRef.current?.close();
  }, [id]);

  const { data, isPending } = useQuery({
       queryKey: [id],
       queryFn: ()=> fetch("item", id.toString()),
       staleTime: 5 * 60 * 1000,
       enabled: !!id,
   });

  const [, requestListLayout] = useLayoutState(0);
  useLayoutEffect(() => {
    if (!isPending) requestListLayout((version) => version + 1);
  }, [data, isPending, requestListLayout]);

  if (isPending) {
    return <StoryTileSkeleton />
  }

  if (!data) {
    return (
      <View style={[styles.container, { borderColor: colors.border, backgroundColor: colors.primary }]}>
        <Text style={[styles.misc, { color: colors.textSecondary }]}>Could not load this story.</Text>
      </View>
    );
  }

  const newComments = addedComments(opened, data.descendants);
  const now = Date.now();
  const domain = domainOf(data.url);
  const comments = data.descendants ?? 0;
  const hot = isHot(data, now);
  const age = ageLabel(data.time, now);

  const onSwipeOpen = (direction: SwipeDirection.LEFT | SwipeDirection.RIGHT) => {
    // The panel opened on the side the finger moved away from: RIGHT = swiped right.
    if (direction === SwipeDirection.RIGHT) {
      if (isBookmarked) removeBookmark(id);
      else addBookmark(id);
    } else {
      shareStory(data);
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    swipeRef.current?.close();
  };

  const actionPanel = (label: string) => (progress: SharedValue<number>) => (
    <ActionPanel label={label} progress={progress} background={colors.link} color={colors.primary} />
  );

  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      friction={2}
      overshootLeft={false}
      overshootRight={false}
      dragOffsetFromLeft={20}
      dragOffsetFromRight={-20}
      renderLeftActions={actionPanel(isBookmarked ? "Unsave" : "Save")}
      renderRightActions={actionPanel("Share")}
      onSwipeableOpen={onSwipeOpen}
    >
      <TouchableOpacity
        onPress={() => openStory(data, router)}
        activeOpacity={0.8}
      >
        <View
          style={[
            styles.container,
            { borderColor: colors.border, backgroundColor: colors.primary },
          ]}
        >
          {/* Only the contents fade: the card stays opaque so the swipe panels never show through */}
          <View style={{ opacity: dimmed ? 0.55 : 1 }}>
          <Text style={[styles.title, { color: colors.text }]}>{data.title}</Text>
          <View style={styles.flexRow}>
            <Text style={[styles.subTitleLight, { color: colors.textSecondary }]}>{`>`}</Text>
            <Text style={[styles.subTitleDark, { color: colors.text }]}>{` ${data.by}`}</Text>
            {domain && (
              <Text numberOfLines={1} style={[styles.url, { color: colors.link }]}>
                {domain}
              </Text>
            )}
          </View>
          <View style={styles.statsRow}>
            {isNew && (
              <Text style={[styles.newBadge, { color: colors.primary, backgroundColor: colors.link }]}>NEW</Text>
            )}
            {hot && <Text style={[styles.misc, { color: colors.text }]}>🔥 Hot</Text>}
            {data.score != null && <Text style={[styles.misc, { color: colors.text }]}>▲ {data.score}</Text>}
            {comments > 0 && <Text style={[styles.misc, { color: colors.text }]}>💬 {comments}</Text>}
            {newComments > 0 && (
              <Text style={[styles.misc, { color: colors.link, fontWeight: "600" }]}>
                +{newComments} {newComments === 1 ? "comment" : "comments"}
              </Text>
            )}
            {age !== "" && <Text style={[styles.misc, { color: colors.textSecondary }]}>{age}</Text>}
            {isBookmarked && (
              <MaterialCommunityIcons
                name="bookmark"
                size={12}
                color={colors.backButton}
                style={styles.bookmarkMark}
              />
            )}
          </View>
          </View>
        </View>
      </TouchableOpacity>
    </ReanimatedSwipeable>
  );
}

export default StoryTile;
