import maplibregl, { type Map as MLMap, type StyleSpecification } from "maplibre-gl";
import type { Data } from "./data";

export const GOLD = "#f5c04a";
export const BG = "#07080b";
export const LAND = "#101218";

/** Glow passes: wide and faint to thin and bright. Line widths scale with zoom. */
export const GLOW_PASSES = [
  { id: "glow-0", width: 16, blur: 14, opacity: 0.06 },
  { id: "glow-1", width: 7, blur: 5, opacity: 0.16 },
  { id: "glow-2", width: 2.6, blur: 1.2, opacity: 0.55 },
  { id: "glow-3", width: 0.9, blur: 0, opacity: 0.95 },
] as const;

/** Zoom-dependent width. `factor` is an optional data expression multiplied into every stop (zoom must stay top level). */
export function zoomWidth(w: number, mainBoost = true, factor?: unknown): unknown {
  const raw = mainBoost ? ["case", ["==", ["get", "m"], 1], w, w * 0.6] : w;
  const base = factor === undefined ? raw : ["*", raw, factor];
  return ["interpolate", ["exponential", 1.6], ["zoom"], 3, ["*", base, 0.45], 6, ["*", base, 1], 10, ["*", base, 2.6], 14, ["*", base, 6]];
}

export function baseStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
    sources: {},
    layers: [{ id: "bg", type: "background", paint: { "background-color": BG } }],
  };
}

export function createMap(container: HTMLElement, data: Data, interactive = true): MLMap {
  const map = new maplibregl.Map({
    container,
    style: baseStyle(),
    center: [14, 41.5],
    zoom: 3.6,
    minZoom: 2.5,
    maxZoom: 15,
    attributionControl: false,
    interactive,
    hash: false,
    dragRotate: true,
  });
  map.on("load", () => {
    map.addSource("land", { type: "geojson", data: data.land as never });
    map.addLayer({ id: "land", type: "fill", source: "land", paint: { "fill-color": LAND } });
    map.addLayer({
      id: "coast",
      type: "line",
      source: "land",
      paint: { "line-color": "#1c2029", "line-width": 0.6 },
    });
  });
  return map;
}

/** Adds the four glow layers for a roads source. Colour can be a constant or an expression. */
export function addGlow(map: MLMap, sourceId: string, prefix: string, color: unknown = GOLD, before?: string): string[] {
  const ids: string[] = [];
  for (const p of GLOW_PASSES) {
    const id = `${prefix}-${p.id}`;
    map.addLayer(
      {
        id,
        type: "line",
        source: sourceId,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": color as never,
          "line-width": zoomWidth(p.width) as never,
          "line-blur": zoomWidth(p.blur, false) as never,
          "line-opacity": p.opacity,
        },
      },
      before,
    );
    ids.push(id);
  }
  return ids;
}

export function setGlowPaint(map: MLMap, ids: string[], prop: string, value: unknown | ((i: number) => unknown)): void {
  ids.forEach((id, i) => {
    if (map.getLayer(id))
      map.setPaintProperty(id, prop as never, (typeof value === "function" ? (value as (i: number) => unknown)(i) : value) as never);
  });
}

export function onceLoaded(map: MLMap): Promise<void> {
  return map.loaded() && map.isStyleLoaded() ? Promise.resolve() : new Promise((r) => map.once("load", () => r()));
}
