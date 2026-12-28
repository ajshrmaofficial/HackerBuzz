/** How many ids in `latest` are not on screen. A change of order alone counts as zero. */
export function countNewIds(shown: readonly number[], latest: readonly number[]): number {
  const onScreen = new Set(shown);
  return latest.filter(id => !onScreen.has(id)).length;
}

/** Stories and comments are cached under `[id]`; story lists under `[listName]`. */
export const isItemQueryKey = (queryKey: readonly unknown[]) => typeof queryKey[0] === "number";
