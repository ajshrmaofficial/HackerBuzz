import { HN_ITEM_TYPE } from "@/utility/definitions";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { ImperativeRouter, useRouter } from "expo-router";
import { useLayoutEffect } from "react";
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
import SwipeRow from "./swipeRow";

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

  const buzz = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  const onSwipeRight = () => {
    if (isBookmarked) removeBookmark(id);
    else addBookmark(id);
    buzz();
  };
  const onSwipeLeft = () => {
    shareStory(data);
    buzz();
  };

  return (
    <SwipeRow
      resetKey={id}
      rightLabel={isBookmarked ? "Unsave" : "Save"}
      leftLabel="Share"
      onSwipeRight={onSwipeRight}
      onSwipeLeft={onSwipeLeft}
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
    </SwipeRow>
  );
}

export default StoryTile;
