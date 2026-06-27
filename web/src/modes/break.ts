import { UnionFind } from "../lib/graph";
import { setGlowPaint } from "../map";
import type { Mode } from "../types";
import { curveChart, fmt, h, segmented, slider, stat } from "../ui";
import { panelSection, para, resetRoads, setRoadStates, addStateGlow, removeStateGlow } from "./common";

type Strategy = "random" | "targeted";

let glowIds: string[] = [];

export const breakMode: Mode = {
  id: "break",
  label: "Break the empire",
  key: "7",
  kind: "map",
  blurb: "Cut roads at random or the most central ones first, and watch the network fall apart.",
  enter(ctx) {
    resetRoads(ctx);
    glowIds = addStateGlow(ctx, "brk");
    const { map, data } = ctx;
    const feats = data.roads.features;
    const rr = feats.map((f) => f.properties.rr);
    const rt = feats.map((f) => f.properties.rt);
    let strategy: Strategy = "targeted";
    let frac = 0.05;
    const k = new Float64Array(feats.length);

    setGlowPaint(map, glowIds, "line-color", [
      "match",
      ["coalesce", ["feature-state", "k"], 0],
      -1,
      "#ff2e2e",
      0,
      "#f5c04a",
      1,
      "#4cc9f0",
      2,
      "#e056fd",
      3,
      "#7bed9f",
      4,
      "#ff9f43",
      "#6c5b5b",
    ]);
    setGlowPaint(map, glowIds, "line-opacity", (i: number) => [
      "case",
      ["==", ["coalesce", ["feature-state", "k"], 0], -1],
      i === 3 ? 0.35 : 0,
      [0.06, 0.16, 0.55, 0.95][i],
    ]);

    const nComp = h("span");
    const giant = h("span");
    const statsEl = h("div", { class: "stats" }, stat("largest piece", ""), stat("pieces", ""));
    const chart = curveChart(
      [
        { values: data.metrics.percolation.random, color: "#4cc9f0", label: "random cuts" },
        { values: data.metrics.percolation.targeted, color: "#ff5a36", label: "most central first" },
      ],
      { xLabel: "share of road segments removed", yLabel: "largest connected piece", xMax: 0.6 },
    );

    const update = (): void => {
      const rank = strategy === "random" ? rr : rt;
      const n = data.raw.nodes.length;
      const uf = new UnionFind(n);
      for (let i = 0; i < feats.length; i++) if (rank[i] >= frac) uf.union(data.raw.a[i], data.raw.b[i]);
      // rank components by size
      const sizes = new Map<number, number>();
      for (let v = 0; v < n; v++) {
        const r = uf.find(v);
        sizes.set(r, (sizes.get(r) ?? 0) + 1);
      }
      const order = [...sizes.entries()].sort((a, b) => b[1] - a[1]);
      const idx = new Map(order.map(([r], i) => [r, i]));
      for (let i = 0; i < feats.length; i++) k[i] = rank[i] < frac ? -1 : Math.min(idx.get(uf.find(data.raw.a[i]))!, 5);
      setRoadStates(map, k, "k");
      const nontrivial = order.filter(([, s]) => s > 1).length;
      statsEl.replaceChildren(
        stat("largest piece", fmt.pct(order[0][1] / n), "of all junctions"),
        stat("pieces", fmt.int(nontrivial), "with 2+ junctions"),
      );
      chart.mark(frac);
      void nComp;
      void giant;
    };

    let pending = 0;
    const schedule = (): void => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(update);
    };
    const s = slider({
      min: 0,
      max: 0.6,
      step: 0.005,
      value: frac,
      label: "Roads cut",
      format: (v) => fmt.pct(v, 1),
      onInput: (v) => {
        frac = v;
        schedule();
      },
    });
    ctx.panel.append(
      panelSection(
        "Percolation",
        segmented<Strategy>(
          [
            { value: "targeted", label: "Most central first" },
            { value: "random", label: "Random" },
          ],
          strategy,
          (v) => {
            strategy = v;
            schedule();
          },
        ),
        s.el,
        statsEl,
        chart.el,
        para(
          "Each cut removes a road segment. Union-find groups what is still connected; the biggest piece stays gold, the next ones get their own colour, cut roads are red. Random cuts barely hurt: the network has many loops. Cutting by betweenness breaks it fast: 10% of segments removed leaves the largest piece at well under half the network. That is the classic signature of a network with a few critical corridors.",
        ),
      ),
    );
    update();
  },
  exit(ctx) {
    removeStateGlow(ctx, glowIds);
    glowIds = [];
    resetRoads(ctx);
  },
};
