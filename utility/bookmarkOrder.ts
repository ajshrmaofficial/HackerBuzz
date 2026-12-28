/** Pure ordering for the Bookmarks screen. No React Native imports on purpose. */

type Meta = { id: number; savedAt: number; unread: boolean };

/**
 * Unread first, then newest saved first. A bookmark with no metadata yet counts as unread
 * and oldest. Ties fall back to the higher story id (a newer story).
 */
export function orderBookmarks(ids: readonly number[], meta: readonly Meta[]): number[] {
  const byId = new Map(meta.map(m => [m.id, m]));
  const info = (id: number) => {
    const m = byId.get(id);
    return { unread: m ? m.unread : true, savedAt: m ? m.savedAt : 0 };
  };
  return [...ids].sort((a, b) => {
    const x = info(a);
    const y = info(b);
    if (x.unread !== y.unread) return x.unread ? -1 : 1;
    if (x.savedAt !== y.savedAt) return y.savedAt - x.savedAt;
    return b - a;
  });
}
