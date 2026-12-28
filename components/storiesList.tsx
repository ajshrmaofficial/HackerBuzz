import { useEffect, useState } from "react";
import { RefreshControl, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FlashList } from "@shopify/flash-list";
import { useTheme } from "@/theme/context";
import { HN_API_ITEM_TYPE } from "@/utility/definitions";
import { countNewIds, isItemQueryKey } from "@/utility/feed";
import { seeStories } from "@/utility/history/store";
import { fetch, reconnectIfDisconnected } from "@/utility/HN_Firebase";
import { withTimeout } from "@/utility/withTimeout";
import Loader from "./loader";
import NewStoriesPill from "./newStoriesPill";
import StoryTile from "./storyTile";

/** The longest the pull-to-refresh spinner stays up. */
const REFRESH_TIMEOUT_MS = 10_000;

const StoriesList = ({ currentSelectedStoryType }: { currentSelectedStoryType: HN_API_ITEM_TYPE }) => {
    const { colors } = useTheme();
    const queryClient = useQueryClient();
    const [refreshing, setRefreshing] = useState(false);

    const { data: latest, isPending, refetch } = useQuery<number[] | null>({
       queryKey: [currentSelectedStoryType],
       queryFn: () => fetch(currentSelectedStoryType),
       staleTime: 5 * 60 * 1000,
       retry: 1,
    });

    // The ids on screen. Newer results wait until the reader asks for them.
    const [screen, setScreen] = useState<{ ids: number[]; version: number }>();
    if (!screen && latest) setScreen({ ids: latest, version: 0 });

    // Remembered so that a later visit can tell which stories are new
    const shownIds = screen?.ids;
    useEffect(() => {
        if (shownIds) void seeStories(currentSelectedStoryType, shownIds);
    }, [currentSelectedStoryType, shownIds]);

    const show = (ids: number[]) =>
        setScreen((previous) =>
            previous && previous.ids !== ids ? { ids, version: previous.version + 1 } : previous
        );

    const onRefresh = async () => {
        setRefreshing(true);
        reconnectIfDisconnected();

        let refreshed: number[] | null | undefined;
        const work = Promise.all([
            refetch().then((result) => {
                if (result.isSuccess) refreshed = result.data;
            }),
            // Scores and comment counts of the stories themselves
            queryClient.invalidateQueries({ predicate: (query) => isItemQueryKey(query.queryKey) }),
        ]);
        // Offline or very slow: keep the current list. A late result shows up as the pill.
        await withTimeout(work, REFRESH_TIMEOUT_MS).catch(() => {});

        if (refreshed) show(refreshed);
        setRefreshing(false);
    };

    const newCount = screen && latest ? countNewIds(screen.ids, latest) : 0;

    return (
        <View style={{ flex: 1, backgroundColor: colors.primary }}>
            {screen ? (
                <FlashList<number>
                    // A new instance for each applied list, so it starts at the top
                    key={screen.version}
                    data={screen.ids}
                    renderItem={({item})=> <StoryTile id={item} list={currentSelectedStoryType} />}
                    keyExtractor={(item) => `story-${item}`}
                    contentContainerStyle={{backgroundColor: colors.primary}}
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={onRefresh}
                            tintColor={colors.text}
                            colors={[colors.link]}
                            progressBackgroundColor={colors.secondary}
                        />
                    }
                />
            ) : isPending ? (
                <Loader />
            ) : (
                <View style={styles.error}>
                    <Text style={{ color: colors.text }}>Could not load stories.</Text>
                    <TouchableOpacity
                        onPress={() => {
                            reconnectIfDisconnected();
                            refetch();
                        }}
                        style={[styles.retry, { borderColor: colors.border }]}
                        accessibilityRole="button"
                    >
                        <Text style={{ color: colors.link }}>Try again</Text>
                    </TouchableOpacity>
                </View>
            )}
            {!refreshing && newCount > 0 && latest && <NewStoriesPill list={currentSelectedStoryType} count={newCount} onPress={() => show(latest)} />}
        </View>
    );
}

const styles = StyleSheet.create({
    error: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
    retry: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20, borderWidth: 1 },
});

export default StoriesList;
