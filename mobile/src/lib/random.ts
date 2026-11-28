/**
 * Chance that stays put. A screen makes one random seed when it opens; everything "random" it
 * then shows is worked out from that seed, so it does not change each time the screen is drawn.
 */

/** Scrambles a key with a seed (0 to 1) into a whole number: the same every time for the same two, and unrelated to the key's own order. */
export function scramble(seed: number, key: string): number {
  let hash = Math.floor(seed * 0xffffffff) >>> 0;
  for (let index = 0; index < key.length; index += 1) {
    hash = Math.imul(hash ^ key.charCodeAt(index), 0x9e3779b1);
    hash ^= hash >>> 15;
  }
  return hash >>> 0;
}

/**
 * Picks up to `count` of the items, the heavier ones more often, without picking any twice.
 * The pick depends only on the seed and on each item's own key and weight, so adding or
 * removing one item leaves the rest of the pick as it was (unless that item itself gets in).
 */
export function pickByWeight<Item>(items: readonly Item[], count: number, seed: number, keyOf: (item: Item) => string, weightOf: (item: Item) => number): Item[] {
  return items
    .filter((item) => weightOf(item) > 0)
    .map((item) => {
      // A number between 0 and 1 (never 0) for this item, then stretched by its weight: a
      // heavy item gets a small rank more often, and the smallest ranks win.
      const chance = (scramble(seed, keyOf(item)) + 1) / 0x100000000;
      return { item, rank: -Math.log(chance) / weightOf(item) };
    })
    .sort((a, b) => a.rank - b.rank)
    .slice(0, Math.max(0, count))
    .map(({ item }) => item);
}
