import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClient } from "@tanstack/react-query";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import {
  persistQueryClientRestore,
  persistQueryClientSubscribe,
} from "@tanstack/react-query-persist-client";
import { CACHE_MAX_AGE_MS, isWorthSaving, trimFeedCache } from "./feedCache";

export const queryClient = new QueryClient({
  // Entries must live at least as long as they are saved for, or they are dropped early.
  defaultOptions: { queries: { gcTime: CACHE_MAX_AGE_MS } },
});

const persistOptions = {
  queryClient,
  maxAge: CACHE_MAX_AGE_MS,
  persister: createAsyncStoragePersister({
    storage: AsyncStorage,
    key: "feedCache.v1",
    throttleTime: 2000,
    serialize: client => JSON.stringify(trimFeedCache(client, Date.now())),
    deserialize: raw => trimFeedCache(JSON.parse(raw), Date.now()),
  }),
  dehydrateOptions: { shouldDehydrateQuery: isWorthSaving },
};

/** Load the saved feed, then keep it up to date. Never rejects. Returns a stop function. */
export async function restoreFeedCache(): Promise<() => void> {
  try {
    await persistQueryClientRestore(persistOptions);
  } catch (error) {
    console.warn("[feed] could not load the saved feed", error);
  }
  return persistQueryClientSubscribe(persistOptions);
}
