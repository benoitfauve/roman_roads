import maplibregl from "maplibre-gl";
import { GLOW_PASSES, setGlowPaint } from "../map";
import type { Mode } from "../types";
import { fmt, h, segmented, slider } from "../ui";
import { panelSection, para, resetRoads } from "./common";

let marker: maplibregl.Marker | null = null;
let prevBase: "none" | "streets" | "sat" = "none";

/** Distance from a point to a polyline in km (local planar approximation). */
function pointLineKm(lon: number, lat: number, line: [number, number][]): number {
  const k = Math.cos((lat * Math.PI) / 180) * 111.32;
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const ax = (line[i - 1][0] - lon) * k,
      ay = (line[i - 1][1] - lat) * 110.57;
    const bx = (line[i][0] - lon) * k,
      by = (line[i][1] - lat) * 110.57;
    const dx = bx - ax,
      dy = by - ay;
    const l2 = dx * dx + dy * dy || 1e-12;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

export const modernMode: Mode = {
  id: "modern",
  label: "Roman under modern",
  key: "0",
  kind: "map",
  blurb: "The ancient network over today's map, and the nearest Roman road to you.",
  enter(ctx) {
    resetRoads(ctx);
    const { map, data } = ctx;
    // uses the global basemap switch; remember what it was to restore it on exit
    prevBase = ctx.layers.basemap;
    if (ctx.layers.basemap === "none") ctx.layers.setBasemap("streets");
    setGlowPaint(map, ctx.glow, "line-opacity", (i: number) => Math.min(1, GLOW_PASSES[i].opacity * 1.1));
    const result = h("div", { class: "result" });
    const locate = (): void => {
      if (!navigator.geolocation) return void (result.textContent = "Geolocation is not available in this browser.");
      result.textContent = "Locating...";
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { longitude: lon, latitude: lat } = pos.coords;
          let best = { km: Infinity, i: -1 };
          for (const f of data.roads.features) {
            const [x0, y0] = f.geometry.coordinates[0];
            if (Math.abs(x0 - lon) > 4 || Math.abs(y0 - lat) > 3) continue;
            const km = pointLineKm(lon, lat, f.geometry.coordinates);
            if (km < best.km) best = { km, i: f.properties.i };
          }
          marker?.remove();
          marker = new maplibregl.Marker({ element: h("div", { class: "origin-dot" }) }).setLngLat([lon, lat]).addTo(map);
          if (best.i < 0) {
            result.textContent = "No Roman road within a few hundred km: outside the empire, or at sea.";
            map.flyTo({ center: [lon, lat], zoom: 6 });
            return;
          }
          const f = data.roads.features[best.i];
          const cert = ["known with certainty", "conjectured", "hypothetical"][f.properties.c];
          result.innerHTML = `Nearest Roman road: <b>${f.properties.n ?? "unnamed"}</b>, ${fmt.km(best.km).replace(" km", "")} km away (${cert}).`;
          map.flyTo({ center: [lon, lat], zoom: Math.max(9, 13 - Math.log2(Math.max(best.km, 1))) });
        },
        () => (result.textContent = "Location permission refused or unavailable."),
        { enableHighAccuracy: false, timeout: 10000 },
      );
    };
    ctx.panel.append(
      panelSection(
        "Then and now",
        slider({
          min: 0,
          max: 1,
          step: 0.05,
          value: 0.85,
          label: "Modern map",
          format: (v) => fmt.pct(v),
          onInput: (v) => ctx.layers.setOpacity(v),
        }).el,
        segmented(
          [
            { value: "streets", label: "Streets" },
            { value: "sat", label: "Satellite" },
          ],
          ctx.layers.basemap === "sat" ? "sat" : "streets",
          (v) => ctx.layers.setBasemap(v as "streets" | "sat"),
        ),
        h("button", { class: "btn", onclick: locate }, "Nearest Roman road to me"),
        result,
        para(
          'Zoom in on a region you know: many national roads and motorways still follow a Roman line, especially in France, Italy and England. Satellite view at zoom 14 and more shows field boundaries and hedges that still follow the old alignments. Your position is used only in this browser, never sent anywhere. Basemaps: Esri, OpenStreetMap contributors. The Itiner-e map (<a href="https://itiner-e.org">itiner-e.org</a>) has its own satellite and modern-road views with per-segment sources.',
        ),
      ),
    );
  },
  exit(ctx) {
    marker?.remove();
    marker = null;
    ctx.layers.setOpacity(0.85);
    ctx.layers.setBasemap(prevBase);
    resetRoads(ctx);
  },
};
