import { StyleSheet, View, FlatList, Text } from "react-native";
import { useMemo } from "react";
import StoryTile from "@/components/storyTile";
import { useTheme } from "@/theme/context";
import { useBookmarks } from "@/utility/bookmarkContext";
import { useNotifState } from "@/utility/notifications/store";
import { orderBookmarks } from "@/utility/bookmarkOrder";

export default function Bookmarks() {
  const { colors } = useTheme();
  const { bookmarks, isLoaded } = useBookmarks();
  const { bookmarks: meta } = useNotifState();

  const ids = useMemo(() => orderBookmarks(Array.from(bookmarks), meta), [bookmarks, meta]);
  const readIds = useMemo(() => new Set(meta.filter(b => !b.unread).map(b => b.id)), [meta]);

  return (
    <View style={[styles.container, { backgroundColor: colors.primary }]}>
      {ids.length > 0 && (
        <FlatList
          data={ids}
          renderItem={({ item }) => <StoryTile id={item} dimmed={readIds.has(item)} />}
          keyExtractor={(item) => `story-${item}`}
        />
      )}
      {ids.length === 0 && isLoaded && (
        <View style={styles.empty}>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>No bookmarks yet</Text>
          <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
            Swipe a story to the right to save it, or tap the bookmark icon while reading a discussion.
            Unread saves show up first.
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    rowGap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "600",
  },
  emptyText: {
    fontSize: 13,
    textAlign: "center",
  },
});
