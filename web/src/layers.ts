/**
 * Global map switches, available in every map mode:
 * - basemap: none, modern streets (Esri dark gray) or satellite (Esri imagery), under the roads;
 * - 2008 overlay: the DARMC roads on top, coloured by the scale of the map they were traced from.
 */
import type { Map as MLMap, MapLayerMouseEvent } from "maplibre-gl";
import { loadHarvard } from "./data";
import { h, segmented } from "./ui";

export type Basemap = "none" | "streets" | "sat";

const ESRI = (service: string): string => `https://services.arcgisonline.com/ArcGIS/rest/services/${service}/MapServer/tile/{z}/{y}/{x}`;
export const SCALE_COLOR = ["match", ["get", "s"], "150K", "#7dffb3", "500K", "#4cc9f0", "1M", "#b388ff", "TIB", "#ff9f43", "#9aa3b5"];
const SCALE_TEXT: Record<string, string> = {
  "150K": "a 1:150,000 map (1 mm = 150 m)",
  "500K": "a 1:500,000 map (1 mm = 500 m)",
  "1M": "a 1:1,000,000 map (1 mm = 1 km)",
  TIB: "the Tabula Imperii Byzantini",
};
const LEGEND: [string, string][] = [
  ["#f5c04a", "2025 Itiner-e"],
  ["#7dffb3", "2008, from 1:150,000 maps"],
  ["#4cc9f0", "2008, from 1:500,000 maps"],
  ["#b388ff", "2008, from 1:1,000,000 maps"],
  ["#ff9f43", "2008, Tabula Imperii Byzantini"],
  ["#9aa3b5", "2008, scale not recorded"],
];

function store(key: string, value?: string): string | null {
  try {
    if (value !== undefined) localStorage.setItem(key, value);
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Adds the basemap rasters to a map, below `beforeId`. Safe to call twice. */
export function addBasemaps(map: MLMap, beforeId: string | undefined, basemap: Basemap, opacity: number): void {
  if (!map.getSource("g-streets"))
    map.addSource("g-streets", {
      type: "raster",
      tiles: [ESRI("Canvas/World_Dark_Gray_Base")],
      tileSize: 256,
      maxzoom: 16,
      attribution: "Basemap: Esri, HERE, Garmin, © OpenStreetMap contributors",
    });
  if (!map.getSource("g-sat"))
    map.addSource("g-sat", {
      type: "raster",
      tiles: [ESRI("World_Imagery")],
      tileSize: 256,
      maxzoom: 18,
      attribution: "Imagery: Esri, Maxar, Earthstar Geographics",
    });
  for (const id of ["g-streets", "g-sat"])
    if (!map.getLayer(id))
      map.addLayer({ id, type: "raster", source: id, layout: { visibility: "none" }, paint: { "raster-opacity": opacity } }, beforeId);
  setBasemapOn(map, basemap, opacity);
}

function setBasemapOn(map: MLMap, basemap: Basemap, opacity: number): void {
  if (!map.getLayer("g-streets")) return;
  map.setLayoutProperty("g-streets", "visibility", basemap === "streets" ? "visible" : "none");
  map.setLayoutProperty("g-sat", "visibility", basemap === "sat" ? "visible" : "none");
  map.setPaintProperty("g-streets", "raster-opacity", opacity);
  map.setPaintProperty("g-sat", "raster-opacity", opacity);
}

export interface Layers {
  basemap: Basemap;
  overlay: boolean;
  opacity: number;
  setBasemap(b: Basemap): void;
  setOpacity(o: number): void;
  setOverlay(on: boolean): void;
  /** maps that mirror the basemap (the left map of the swipe view) */
  mirrors: Set<MLMap>;
}

export function createLayers(
  map: MLMap,
  glowIds: string[],
  host: HTMLElement,
  tooltip: (html: string | null, x?: number, y?: number) => void,
): Layers {
  const saved = store("viae.basemap") as Basemap | null;
  const L: Layers = {
    basemap: saved === "streets" || saved === "sat" ? saved : "none",
    overlay: store("viae.overlay") === "1",
    opacity: 0.85,
    mirrors: new Set(),
    setBasemap(b) {
      L.basemap = b;
      store("viae.basemap", b);
      for (const m of [map, ...L.mirrors]) setBasemapOn(m, b, L.opacity);
      baseSeg.querySelectorAll("button").forEach((btn) => btn.classList.toggle("on", btn.dataset.v === b));
    },
    setOpacity(o) {
      L.opacity = o;
      for (const m of [map, ...L.mirrors]) setBasemapOn(m, L.basemap, o);
    },
    setOverlay(on) {
      L.overlay = on;
      store("viae.overlay", on ? "1" : "0");
      overlayBtn.classList.toggle("on", on);
      overlayBtn.setAttribute("aria-pressed", on ? "true" : "false");
      legend.hidden = !on;
      if (on) void showOverlay();
      else if (map.getLayer("g-hv")) map.setLayoutProperty("g-hv", "visibility", "none");
    },
  };
  addBasemaps(map, glowIds[0], L.basemap, L.opacity);

  const showOverlay = async (): Promise<void> => {
    const hv = await loadHarvard();
    if (!map.getSource("g-hv")) map.addSource("g-hv", { type: "geojson", data: hv as never });
    if (!map.getLayer("g-hv")) {
      map.addLayer({
        id: "g-hv",
        type: "line",
        source: "g-hv",
        layout: { "line-cap": "round" },
        paint: {
          "line-color": SCALE_COLOR as never,
          "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.7, 10, 2.4] as never,
          "line-opacity": 0.9,
        },
      });
      map.on("mousemove", "g-hv", (e: MapLayerMouseEvent) => {
        const s = (e.features?.[0]?.properties as { s?: string } | undefined)?.s ?? "";
        tooltip(
          `<b>2008 DARMC</b><br>traced from ${SCALE_TEXT[s] ?? "a map of unknown scale"}`,
          e.originalEvent.clientX,
          e.originalEvent.clientY,
        );
      });
      map.on("mouseleave", "g-hv", () => tooltip(null));
    }
    if (L.overlay) {
      map.setLayoutProperty("g-hv", "visibility", "visible");
      map.moveLayer("g-hv");
    }
  };

  // ---- UI: a small box at the bottom left
  const baseSeg = segmented<Basemap>(
    [
      { value: "none", label: "No map" },
      { value: "streets", label: "Streets" },
      { value: "sat", label: "Satellite" },
    ],
    L.basemap,
    (v) => L.setBasemap(v),
  );
  baseSeg.querySelectorAll("button").forEach((btn, i) => (btn.dataset.v = ["none", "streets", "sat"][i]));
  const overlayBtn = h("button", { class: "toggle", "aria-pressed": "false", title: "Show the 2008 DARMC roads on top (O)" }, "2008 roads");
  overlayBtn.addEventListener("click", () => L.setOverlay(!L.overlay));
  const legend = h(
    "div",
    { class: "legend compact" },
    ...LEGEND.map(([c, l]) => h("div", { class: "legend-row" }, h("span", { class: "swatch", style: `background:${c}` }), l)),
  );
  legend.hidden = true;
  host.append(h("div", { class: "layers-box", role: "group", "aria-label": "Map layers" }, baseSeg, overlayBtn, legend));
  L.setOverlay(L.overlay);
  return L;
}
