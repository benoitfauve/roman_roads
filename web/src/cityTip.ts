import type { City } from "./data";

/** Tooltip for a city: Latin name, modern name, Pleiades id. */
export function cityTip(c: Pick<City, "latin" | "modern"> & { pleiades?: string | null }): string {
  const pl = c.pleiades ? `<br><span class="muted">Pleiades ${c.pleiades}</span>` : "";
  return `<b>${c.latin}</b><br>today: <b>${c.modern}</b>${pl}`;
}

/** Nearest item to a screen point within maxPx, or null. */
export function nearestOnScreen<T>(items: T[], pos: (t: T) => [number, number], sx: number, sy: number, maxPx = 18): T | null {
  let best: T | null = null,
    bd = maxPx;
  for (const it of items) {
    const [x, y] = pos(it);
    const d = Math.hypot(x - sx, y - sy);
    if (d < bd) {
      bd = d;
      best = it;
    }
  }
  return best;
}
