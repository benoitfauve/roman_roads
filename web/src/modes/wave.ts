import maplibregl from "maplibre-gl";
import { nearestNode } from "../data";
import { dijkstra } from "../lib/graph";
import { setGlowPaint } from "../map";
import type { Ctx, Mode } from "../types";
import { citySelect, fmt, h, segmented, slider } from "../ui";
import { Listeners, panelSection, para, resetRoads, setRoadStates, addStateGlow, removeStateGlow, SPEEDS } from "./common";

let listeners: Listeners | null = null;
let raf = 0;
let marker: maplibregl.Marker | null = null;

/** Days from a source node to every node; shared with the warp mode. */
export function travelDays(ctx: Ctx, source: number): Float64Array {
  const sp = dijkstra(ctx.data.graph, [source]);
  const out = new Float64Array(sp.dist.length);
  for (let i = 0; i < out.length; i++) out[i] = sp.dist[i] / ctx.state.speed;
  return out;
}

export function originNode(ctx: Ctx): number {
  const o = ctx.state.origin;
  if (o.startsWith("node:")) return parseInt(o.slice(5), 10);
  return ctx.data.cityById.get(o)?.node ?? ctx.data.cityById.get("roma")!.node;
}

export function originLabel(ctx: Ctx): string {
  const c = ctx.data.cityById.get(ctx.state.origin);
  return c ? c.latin : "the chosen point";
}

let glowIds: string[] = [];

export const waveMode: Mode = {
  id: "wave",
  label: "Travel wave",
  key: "3",
  kind: "map",
  blurb: "Pick a city: light spreads along the roads at walking, cart, horse or courier speed.",
  enter(ctx) {
    resetRoads(ctx);
    glowIds = addStateGlow(ctx, "wave");
    const { map, data } = ctx;
    let T = 0,
      maxT = 1,
      playing = true,
      last = 0;
    let days = new Float64Array(0);
    let frontDays = 1;
    let segStart = new Float64Array(0);

    const paint = (): void => {
      const age = ["-", T, ["coalesce", ["feature-state", "t"], 1e6]];
      // wave front white-hot, then each road keeps a colour for its own travel time
      const t = ["coalesce", ["feature-state", "t"], 1e6];
      setGlowPaint(map, glowIds, "line-color", [
        "case",
        ["<", age, 0],
        "#3a2a10",
        ["<", age, frontDays],
        "#ffffff",
        ["interpolate", ["linear"], t, 0, "#fff3c4", 10, "#f5c04a", 30, "#ee8f2e", 60, "#d0542a", 120, "#9b2f6a", 200, "#5b2a86"],
      ]);
      setGlowPaint(map, glowIds, "line-opacity", (i: number) => ["case", ["<", age, 0], i === 3 ? 0.18 : 0.0, [0.12, 0.25, 0.7, 1][i]]);
      timeSlider.set(T);
    };

    const tableEl = h("div", { class: "table" });
    const compute = (): void => {
      const src = originNode(ctx);
      days = travelDays(ctx, src);
      segStart = new Float64Array(data.raw.a.length);
      maxT = 0;
      for (let i = 0; i < segStart.length; i++) {
        const t = Math.min(days[data.raw.a[i]], days[data.raw.b[i]]);
        segStart[i] = Number.isFinite(t) ? t : 1e6;
        if (Number.isFinite(t)) maxT = Math.max(maxT, t);
      }
      frontDays = Math.max(0.5, maxT / 60);
      setRoadStates(map, segStart, "t");
      timeSlider.el.querySelector("input")!.max = String(Math.ceil(maxT));
      const p = data.raw.nodes[src];
      marker?.remove();
      marker = new maplibregl.Marker({ element: h("div", { class: "origin-dot" }) }).setLngLat(p).addTo(map);
      const rows = data.cities
        .filter((c) => c.tier === 1 && Number.isFinite(days[c.node]) && c.node !== src)
        .sort((a, b) => days[a.node] - days[b.node]);
      tableEl.replaceChildren(
        ...rows
          .slice(0, 14)
          .map((c) => h("div", { class: "row" }, h("span", {}, c.latin), h("span", { class: "num" }, fmt.days(days[c.node])))),
      );
      title.textContent = `From ${originLabel(ctx)}`;
      T = 0;
      playing = true;
    };

    const tick = (now: number): void => {
      raf = requestAnimationFrame(tick);
      const dt = last ? (now - last) / 1000 : 0;
      last = now;
      if (!playing) return;
      // the whole empire in about 9 seconds whatever the speed
      T = Math.min(maxT, T + dt * Math.max(maxT / 9, 0.5));
      if (T >= maxT) {
        playing = false;
        frontDays = 0;
      }
      paint();
    };

    const title = h("h3", {}, "");
    const timeSlider = slider({
      min: 0,
      max: 100,
      step: 0.1,
      value: 0,
      label: "Days on the road",
      format: fmt.days,
      onInput: (v) => {
        playing = false;
        T = v;
        paint();
      },
    });
    const playBtn = h("button", { class: "btn", onclick: () => ((playing = !playing), T >= maxT && (T = 0)) }, "Play / pause");
    const sec = panelSection(
      "Travel wave",
      citySelect(data.cities, data.cityById.has(ctx.state.origin) ? ctx.state.origin : "roma", (id) => {
        ctx.state.origin = id;
        ctx.setHash();
        compute();
      }),
      segmented(
        SPEEDS.map((s) => ({ value: s.value, label: s.label })),
        String(ctx.state.speed) as never,
        (v) => {
          ctx.state.speed = parseInt(v, 10);
          ctx.setHash();
          compute();
        },
      ),
      timeSlider.el,
      playBtn,
      title,
      tableEl,
      para(
        'Dijkstra from the origin over 14,800 road segments, cost = length / passability (Itiner-e slope factor). Speeds in km per day. Click anywhere on the map to start from there. For real route planning (foot, ox cart, donkey) use the Itiner-e route finder at <a href="https://itiner-e.org">itiner-e.org</a>; for roads, rivers and sea together, <a href="https://orbis.stanford.edu">ORBIS</a>.',
      ),
    );
    ctx.panel.append(sec);

    listeners = new Listeners(map);
    listeners.on("click", (e: maplibregl.MapMouseEvent) => {
      const n = nearestNode(data.raw, e.lngLat.lng, e.lngLat.lat);
      ctx.state.origin = `node:${n}`;
      ctx.setHash();
      compute();
    });
    listeners.on(
      "mousemove",
      (e: maplibregl.MapLayerMouseEvent) => {
        const f = e.features?.[0];
        if (!f) return;
        const id = f.id as number;
        const d = segStart[id];
        ctx.tooltip(
          `${f.properties?.n ?? "Road"}<br><b>${d < 1e5 ? fmt.days(d) : "not connected"}</b> from ${originLabel(ctx)}`,
          e.originalEvent.clientX,
          e.originalEvent.clientY,
        );
      },
      glowIds[3],
    );
    listeners.on("mouseleave", () => ctx.tooltip(null), glowIds[3]);
    compute();
    raf = requestAnimationFrame(tick);
  },
  pickCity(ctx, city) {
    ctx.state.origin = city.id;
    ctx.setHash();
    ctx.panel.querySelector<HTMLSelectElement>("select")!.value = city.id;
    ctx.panel.querySelector<HTMLSelectElement>("select")!.dispatchEvent(new Event("change"));
  },
  exit(ctx) {
    cancelAnimationFrame(raf);
    listeners?.off();
    marker?.remove();
    marker = null;
    ctx.tooltip(null);
    removeStateGlow(ctx, glowIds);
    glowIds = [];
    resetRoads(ctx);
  },
};
