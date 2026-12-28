/** How many ids in `latest` are not on screen. A change of order alone counts as zero. */
export function countNewIds(shown: readonly number[], latest: readonly number[]): number {
  const onScreen = new Set(shown);
  return latest.filter(id => !onScreen.has(id)).length;
}

/** These lists are newest first, so new stories arrive at the top. HN ranks the others. */
const NEWEST_FIRST: readonly string[] = ["newstories", "jobstories"];

/** What the pill says. Only a newest-first list may promise new stories at the top. */
export function pillText(list: string, newCount: number) {
  if (!NEWEST_FIRST.includes(list)) return { text: "↻ Refresh list", accessibilityLabel: "Refresh list" };
  const label = `${newCount} new ${newCount === 1 ? "story" : "stories"}`;
  return { text: `↑ ${label}`, accessibilityLabel: `Show ${label}` };
}

/** Stories and comments are cached under `[id]`; story lists under `[listName]`. */
export const isItemQueryKey = (queryKey: readonly unknown[]) => typeof queryKey[0] === "number";
