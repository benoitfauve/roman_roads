import type { Map as MLMap } from "maplibre-gl";
import { addGlow, GLOW_PASSES, GOLD, setGlowPaint, zoomWidth } from "../map";
import type { Ctx } from "../types";

/** Restores the default golden glow on the main road layers. */
export function resetRoads(ctx: Ctx): void {
  const { map, glow } = ctx;
  setGlowPaint(map, glow, "line-color", GOLD);
  setGlowPaint(map, glow, "line-opacity", (i: number) => GLOW_PASSES[i].opacity);
  setGlowPaint(map, glow, "line-width", (i: number) => zoomWidth(GLOW_PASSES[i].width));
  for (const id of glow) {
    map.setFilter(id, null);
    map.setLayoutProperty(id, "visibility", "visible");
  }
}

export function setRoadsVisible(ctx: Ctx, visible: boolean): void {
  for (const id of ctx.glow) ctx.map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
}

/** Removes layers and sources whose id starts with a prefix. */
export function removeByPrefix(map: MLMap, prefix: string): void {
  for (const l of map.getStyle().layers ?? []) if (l.id.startsWith(prefix)) map.removeLayer(l.id);
  for (const s of Object.keys(map.getStyle().sources ?? {})) if (s.startsWith(prefix)) map.removeSource(s);
}

/**
 * Modes driven by feature state (wave, break) draw on their own copy of the roads source.
 * MapLibre fails on tile reload when a layer whose paint no longer uses feature state sits on a
 * source that still carries feature state, so the main glow layers never get any.
 */
export const STATE_SOURCE = "roads-fs";
export function addStateGlow(ctx: Ctx, prefix: string): string[] {
  const { map } = ctx;
  if (!map.getSource(STATE_SOURCE)) map.addSource(STATE_SOURCE, { type: "geojson", data: ctx.data.roads as never, promoteId: "i" });
  setRoadsVisible(ctx, false);
  return addGlow(map, STATE_SOURCE, prefix);
}
export function removeStateGlow(ctx: Ctx, ids: string[]): void {
  for (const id of ids) if (ctx.map.getLayer(id)) ctx.map.removeLayer(id);
  ctx.map.removeFeatureState({ source: STATE_SOURCE });
  setRoadsVisible(ctx, true);
}
export function setRoadStates(map: MLMap, values: ArrayLike<number>, key: string): void {
  for (let i = 0; i < values.length; i++) map.setFeatureState({ source: STATE_SOURCE, id: i }, { [key]: values[i] });
}

export function panelSection(title: string, ...children: (Node | string)[]): HTMLElement {
  const s = document.createElement("section");
  const hd = document.createElement("h3");
  hd.textContent = title;
  s.append(hd, ...children);
  return s;
}

export function para(html: string): HTMLParagraphElement {
  const p = document.createElement("p");
  p.innerHTML = html;
  return p;
}

/** Map click / hover helpers that clean up on exit. */
export class Listeners {
  private items: [string, (...a: never[]) => void, string | undefined][] = [];
  constructor(private map: MLMap) {}
  on(type: string, fn: (e: never) => void, layer?: string): void {
    if (layer) this.map.on(type as never, layer, fn as never);
    else this.map.on(type as never, fn as never);
    this.items.push([type, fn, layer]);
  }
  off(): void {
    for (const [type, fn, layer] of this.items) {
      if (layer) this.map.off(type as never, layer, fn as never);
      else this.map.off(type as never, fn as never);
    }
    this.items = [];
  }
}

export const SPEEDS = [
  { value: "20", label: "Ox cart 20", kmDay: 20 },
  { value: "30", label: "On foot 30", kmDay: 30 },
  { value: "50", label: "Horse 50", kmDay: 50 },
  { value: "75", label: "Courier 75", kmDay: 75 },
] as const;
