import type maplibregl from "maplibre-gl";
import { dijkstra, pathTo } from "../lib/graph";
import type { Ctx, Mode } from "../types";
import { citySelect, fmt, h, segmented } from "../ui";
import { panelSection, para, removeByPrefix, resetRoads } from "./common";

const ROMAN_MILE_KM = 1.48;
let raf = 0;
let from = "lutetia",
  to = "roma";

function haversine(a: [number, number], b: [number, number]): number {
  const R = 6371,
    r = Math.PI / 180;
  const dLat = (b[1] - a[1]) * r,
    dLon = (b[0] - a[0]) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
function bearing(a: [number, number], b: [number, number]): number {
  const r = Math.PI / 180;
  const y = Math.sin((b[0] - a[0]) * r) * Math.cos(b[1] * r);
  const x = Math.cos(a[1] * r) * Math.sin(b[1] * r) - Math.sin(a[1] * r) * Math.cos(b[1] * r) * Math.cos((b[0] - a[0]) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}

function route(ctx: Ctx, a: string, b: string): { coords: [number, number][]; cum: number[]; names: string[] } {
  const { data } = ctx;
  const s = data.cityById.get(a)!.node,
    t = data.cityById.get(b)!.node;
  const sp = dijkstra(data.graph, [s]);
  const p = pathTo(sp, t);
  const coords: [number, number][] = [];
  const names: string[] = [];
  p.edges.forEach((e, i) => {
    const u = p.nodes[i];
    let line = data.roads.features[e].geometry.coordinates;
    const n = data.raw.nodes[u];
    const d0 = Math.hypot(line[0][0] - n[0], line[0][1] - n[1]);
    const d1 = Math.hypot(line[line.length - 1][0] - n[0], line[line.length - 1][1] - n[1]);
    if (d1 < d0) line = line.slice().reverse();
    coords.push(...(coords.length ? line.slice(1) : line));
    const nm = data.roads.features[e].properties.n;
    if (nm && names[names.length - 1] !== nm) names.push(nm);
  });
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + haversine(coords[i - 1], coords[i]));
  return { coords, cum, names };
}

export const rideMode: Mode = {
  id: "ride",
  label: "Ride the road",
  key: "9",
  kind: "map",
  blurb: "A camera rides the shortest road between two cities over 3D terrain, milestone by milestone.",
  enter(ctx) {
    resetRoads(ctx);
    const { map, data } = ctx;
    map.addSource("ride-dem", {
      type: "raster-dem",
      tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
      encoding: "terrarium",
      tileSize: 256,
      maxzoom: 13,
      attribution: "Terrain: Mapzen / AWS Open Data (terrarium tiles)",
    });
    map.addLayer(
      {
        id: "ride-hill",
        type: "hillshade",
        source: "ride-dem",
        paint: {
          "hillshade-shadow-color": "#000000",
          "hillshade-highlight-color": "#3a3f4d",
          "hillshade-accent-color": "#151821",
          "hillshade-exaggeration": 0.6,
        },
      },
      ctx.glow[0],
    );
    map.setTerrain({ source: "ride-dem", exaggeration: 1.6 });
    map.addSource("ride-route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addSource("ride-miles", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({
      id: "ride-route-glow",
      type: "line",
      source: "ride-route",
      paint: { "line-color": "#fff3c4", "line-width": 14, "line-blur": 10, "line-opacity": 0.35 },
    });
    map.addLayer({ id: "ride-route", type: "line", source: "ride-route", paint: { "line-color": "#fff8e0", "line-width": 3 } });
    map.addLayer({
      id: "ride-miles",
      type: "circle",
      source: "ride-miles",
      minzoom: 9,
      paint: { "circle-radius": 3, "circle-color": "#ffffff", "circle-stroke-color": "#f5c04a", "circle-stroke-width": 1.5 },
    });

    let r = route(ctx, from, to);
    let pos = 0,
      playing = false,
      last = 0,
      speedX = 1,
      smoothBearing = 0;
    const hud = h("div", { class: "stats" });
    const roadEl = h("div", { class: "result" });

    const load = (): void => {
      r = route(ctx, from, to);
      pos = 0;
      (map.getSource("ride-route") as maplibregl.GeoJSONSource).setData({
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: r.coords },
      });
      const miles: GeoJSON.Feature[] = [];
      const total = r.cum[r.cum.length - 1];
      for (let d = 0, j = 0; d < total; d += ROMAN_MILE_KM) {
        while (j < r.cum.length - 2 && r.cum[j + 1] < d) j++;
        const u = (d - r.cum[j]) / (r.cum[j + 1] - r.cum[j] || 1);
        const p = [r.coords[j][0] + u * (r.coords[j + 1][0] - r.coords[j][0]), r.coords[j][1] + u * (r.coords[j + 1][1] - r.coords[j][1])];
        miles.push({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: p } });
      }
      (map.getSource("ride-miles") as maplibregl.GeoJSONSource).setData({ type: "FeatureCollection", features: miles });
      const lons = r.coords.map((c) => c[0]),
        lats = r.coords.map((c) => c[1]);
      map.fitBounds(
        [
          [Math.min(...lons), Math.min(...lats)],
          [Math.max(...lons), Math.max(...lats)],
        ],
        { padding: 80, pitch: 30, duration: 1200 },
      );
      roadEl.textContent = r.names.length ? `Via ${r.names.slice(0, 6).join(", ")}${r.names.length > 6 ? "..." : ""}` : "";
      updateHud();
    };
    const at = (d: number): [number, number] => {
      let j = 0;
      while (j < r.cum.length - 2 && r.cum[j + 1] < d) j++;
      const u = (d - r.cum[j]) / (r.cum[j + 1] - r.cum[j] || 1);
      return [r.coords[j][0] + u * (r.coords[j + 1][0] - r.coords[j][0]), r.coords[j][1] + u * (r.coords[j + 1][1] - r.coords[j][1])];
    };
    const updateHud = (): void => {
      const total = r.cum[r.cum.length - 1];
      hud.replaceChildren(
        h(
          "div",
          { class: "stat" },
          h("div", { class: "stat-v" }, `${fmt.int(pos / ROMAN_MILE_KM)}`),
          h("div", { class: "stat-l" }, `Roman miles of ${fmt.int(total / ROMAN_MILE_KM)}`),
        ),
        h(
          "div",
          { class: "stat" },
          h("div", { class: "stat-v" }, fmt.days(pos / 30)),
          h("div", { class: "stat-l" }, `on foot, ${fmt.days(total / 30)} in all`),
        ),
      );
    };
    const tick = (now: number): void => {
      raf = requestAnimationFrame(tick);
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      if (!playing) return;
      const total = r.cum[r.cum.length - 1];
      pos = Math.min(total, pos + dt * 8 * speedX); // 8 km per second at x1
      if (pos >= total) playing = false;
      const p = at(pos),
        q = at(Math.min(total, pos + 3));
      const b = bearing(p, q);
      const diff = ((b - smoothBearing + 540) % 360) - 180;
      smoothBearing = (smoothBearing + diff * Math.min(1, dt * 2) + 360) % 360;
      map.jumpTo({ center: p, bearing: smoothBearing, pitch: 72, zoom: 12.6 });
      updateHud();
    };
    ctx.panel.append(
      panelSection(
        "Ride the road",
        h(
          "div",
          { class: "pair" },
          citySelect(
            data.cities,
            from,
            (v) => ((from = v), load()),
            (c) => c.giant,
          ),
          citySelect(
            data.cities,
            to,
            (v) => ((to = v), load()),
            (c) => c.giant,
          ),
        ),
        h(
          "div",
          { class: "pair" },
          h(
            "button",
            {
              class: "btn",
              onclick: () => {
                if (pos >= r.cum[r.cum.length - 1]) pos = 0;
                smoothBearing = bearing(at(pos), at(pos + 3));
                playing = !playing;
              },
            },
            "Ride / pause",
          ),
          segmented(
            [
              { value: "1", label: "x1" },
              { value: "4", label: "x4" },
              { value: "16", label: "x16" },
            ],
            "1",
            (v) => (speedX = parseInt(v, 10)),
          ),
        ),
        hud,
        roadEl,
        para(
          'White dots are Roman miles (1.48 km), where milestones stood. Terrain from open elevation tiles, exaggerated 1.6 times. Shortest path by length / passability, so the route avoids steep passes when it can. Itiner-e itself offers 3D terrain and routing at <a href="https://itiner-e.org">itiner-e.org</a>.',
        ),
      ),
    );
    if (map.isStyleLoaded()) load();
    else map.once("idle", load);
    raf = requestAnimationFrame(tick);
  },
  exit(ctx) {
    cancelAnimationFrame(raf);
    ctx.map.setTerrain(null);
    removeByPrefix(ctx.map, "ride-");
    ctx.map.easeTo({ pitch: 0, bearing: 0, duration: 600 });
    resetRoads(ctx);
  },
};
