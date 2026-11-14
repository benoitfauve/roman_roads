import type maplibregl from "maplibre-gl";
import { GLOW_PASSES, setGlowPaint, zoomWidth } from "../map";
import type { Mode } from "../types";
import { barChart, fmt, h, segmented, stat } from "../ui";
import { Listeners, panelSection, para, resetRoads } from "./common";

let listeners: Listeners | null = null;

const ramp = (prop: string): unknown[] => [
  "interpolate",
  ["linear"],
  ["get", prop],
  0,
  "#2b1d4f",
  0.15,
  "#5a2a86",
  0.35,
  "#c2410c",
  0.6,
  "#f5c04a",
  1,
  "#ffffff",
];

export const xrayMode: Mode = {
  id: "xray",
  label: "Network X-ray",
  key: "6",
  kind: "map",
  blurb: "Betweenness centrality: which roads carry the most shortest paths. Do all roads lead to Rome?",
  enter(ctx) {
    resetRoads(ctx);
    const { map, data } = ctx;
    const m = data.metrics;
    let view = "betweenness";
    let prop = "b";
    const show = (v: string): void => {
      view = v;
      if (v === "bridges") {
        setGlowPaint(map, ctx.glow, "line-color", ["case", ["==", ["get", "br"], 1], "#ff3d3d", "#3b3f4a"]);
        setGlowPaint(map, ctx.glow, "line-width", (i: number) => zoomWidth(GLOW_PASSES[i].width));
        setGlowPaint(map, ctx.glow, "line-opacity", (i: number) => [
          "case",
          ["==", ["get", "br"], 1],
          [0.15, 0.3, 0.8, 1][i],
          i === 3 ? 0.4 : 0,
        ]);
      } else {
        setGlowPaint(map, ctx.glow, "line-color", ramp(prop));
        setGlowPaint(map, ctx.glow, "line-width", (i: number) =>
          zoomWidth(GLOW_PASSES[i].width, true, ["+", 0.35, ["*", 2.2, ["get", prop]]]),
        );
        setGlowPaint(map, ctx.glow, "line-opacity", (i: number) => ["*", GLOW_PASSES[i].opacity * 1.3, ["+", 0.3, ["get", prop]]]);
      }
    };
    show("betweenness");

    const city = (id: string) => m.cities.find((c) => c.id === id);
    const rome = city("roma"),
      cons = city("constantinopolis");
    const top = m.cities.slice(0, 10);
    const maxB = top[0]?.betweenness ?? 1;
    const name = (id: string): string => data.cityById.get(id)?.latin ?? id;

    ctx.panel.append(
      panelSection(
        "All roads lead to Rome?",
        h(
          "div",
          { class: "stats" },
          stat(
            "Roma",
            `#${rome?.betweennessRank}`,
            `of ${fmt.int(m.graph.rankedJunctions)} junctions, mean ${fmt.km(rome?.meanKm ?? 0)} to the network`,
          ),
          stat("Constantinopolis", `#${cons?.betweennessRank}`, `mean ${fmt.km(cons?.meanKm ?? 0)} to the network`),
        ),
        segmented(
          [
            { value: "betweenness", label: "Betweenness" },
            { value: "bridges", label: `Bridges (${fmt.int(m.graph.bridges)})` },
          ],
          "betweenness",
          show,
        ),
        segmented(
          [
            { value: "b", label: "Cost: passability" },
            { value: "bt", label: "Cost: Tobler (as in the paper)" },
          ],
          "b",
          (v) => {
            prop = v;
            show(view === "bridges" ? "bridges" : "betweenness");
          },
        ),
        para(
          `Two cost models for the same graph: Itiner-e's passability factor, or walking time from Tobler's hiking function on each segment's average slope, the cost used by Pažout et al. (2026). Rank correlation between the two road rankings: ${m.toblerVsPassabilitySpearman ?? "n/a"} (Spearman). Rome ranks #${rome?.betweennessToblerRank ?? "?"} with Tobler.`,
        ),
        h(
          "div",
          { class: "bars" },
          ...top.map((c) =>
            h(
              "div",
              { class: "barrow" },
              h("span", {}, name(c.id)),
              h("span", { class: "barfill", style: `width:${((100 * c.betweenness) / maxB).toFixed(0)}%` }),
            ),
          ),
        ),
        para(
          'Betweenness = share of all shortest road paths that pass through a road or junction (Brandes algorithm, exact, on the 8,400-junction graph after contracting chains of two-way nodes, cost = length / passability). Rome sits at the end of a peninsula: many roads arrive, few routes pass through. The Balkan corridor (Sirmium, Singidunum, Naissus, Serdica) carries the traffic between east and west, and Constantinople is on it. Sea routes are not in this graph, which is what made Rome reachable in practice. Compare with Pažout, Brughmans, de Soto et al. (2026, <a href="https://www.nature.com/articles/s41467-026-75453-3">Nature Communications</a>): same data, a similar graph (10,516 nodes, 14,901 edges, 13 components; here 10,064, 14,798, 13), but travel time from the Tobler hiking function where this uses the Itiner-e passability factor. Their top path runs along the Mediterranean coasts and through Byzantium, Philippopolis, Serdica and Aquileia; Antioch, Ancyra, Byzantium and Corinth beat Rome, and Rome is not even on the busiest road in Italy (the Adriatic coast). The picture here agrees in broad strokes.',
        ),
      ),
      panelSection(
        "Is it scale-free?",
        barChart(m.graph.degreeHistogram, { log: true, first: 1, xLabel: "roads meeting at a node (degree)", yLabel: "nodes, log" }),
        para(
          `Degree 3 dominates (${fmt.int(m.graph.degreeHistogram[3] ?? 0)} nodes) and the tail stops in the twenties (big city hubs). A scale-free network would show a straight line on a log-log plot; a road network on a map is bounded by geometry, so the 156-node ORBIS result does not carry over to the full network.`,
        ),
      ),
    );

    listeners = new Listeners(map);
    listeners.on(
      "mousemove",
      (e: maplibregl.MapLayerMouseEvent) => {
        const f = e.features?.[0];
        if (!f) return;
        const p = f.properties as { n?: string; b: number; br: number };
        ctx.tooltip(
          `${p.n ?? "Road"}<br>centrality <b>${(p.b * p.b * 100).toFixed(1)}%</b> of max${p.br ? "<br><b>bridge</b>: cutting it splits the network" : ""}`,
          e.originalEvent.clientX,
          e.originalEvent.clientY,
        );
      },
      ctx.glow[1],
    );
    listeners.on("mouseleave", () => ctx.tooltip(null), ctx.glow[1]);
  },
  exit(ctx) {
    listeners?.off();
    ctx.tooltip(null);
    resetRoads(ctx);
  },
};
