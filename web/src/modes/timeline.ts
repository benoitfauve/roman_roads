import type maplibregl from "maplibre-gl";
import { setGlowPaint } from "../map";
import type { Mode } from "../types";
import { fmt, h, slider } from "../ui";
import { Listeners, panelSection, para, resetRoads } from "./common";

let raf = 0;
let listeners: Listeners | null = null;

export const timelineMode: Mode = {
  id: "timeline",
  label: "Build-up",
  key: "t",
  kind: "map",
  blurb: "Roads with a known construction date appear year by year; roads with a known end of use fade out.",
  enter(ctx) {
    resetRoads(ctx);
    const { map, data } = ctx;
    const dated = data.roads.features.filter((f) => f.properties.y0 !== undefined);
    const minY = -320,
      maxY = 740;
    const ended = data.roads.features.filter((f) => f.properties.y1 !== undefined).length;
    const fromField = dated.filter((f) => f.properties.ys === 0).length;
    let year = minY,
      playing = true,
      last = 0;
    const listEl = h("div", { class: "table" });

    const paint = (): void => {
      const age = ["-", year, ["coalesce", ["get", "y0"], 99999]];
      const gone = [">", year, ["coalesce", ["get", "y1"], 99999]];
      setGlowPaint(map, ctx.glow, "line-color", [
        "case",
        ["<", age, 0],
        "#4a5163",
        gone,
        "#8a3b3b",
        ["interpolate", ["linear"], age, 0, "#ffffff", 20, "#ffe08a", 80, "#f5c04a", 300, "#c46a1f"],
      ]);
      setGlowPaint(map, ctx.glow, "line-opacity", (i: number) => [
        "case",
        ["!", ["has", "y0"]],
        i === 3 ? 0.4 : 0,
        ["<", age, 0],
        0,
        gone,
        i === 3 ? 0.55 : 0,
        [0.14, 0.3, 0.8, 1][i],
      ]);
      ys.set(year);
      // what was built in the last 40 years
      const recent = new Map<string, number>();
      for (const f of dated) {
        const y0 = f.properties.y0!;
        if (y0 <= year && y0 > year - 40) {
          const key = f.properties.per ?? f.properties.n ?? "Unnamed works";
          recent.set(key, (recent.get(key) ?? 0) + f.properties.km);
        }
      }
      listEl.replaceChildren(
        ...[...recent.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(([k, km]) => h("div", { class: "row" }, h("span", {}, k), h("span", { class: "num" }, fmt.km(km)))),
      );
    };
    const tick = (now: number): void => {
      raf = requestAnimationFrame(tick);
      const dt = last ? (now - last) / 1000 : 0;
      last = now;
      if (!playing) return;
      year = Math.min(maxY, year + dt * 45);
      if (year >= maxY) playing = false;
      paint();
    };
    const ys = slider({
      min: minY,
      max: maxY,
      step: 1,
      value: year,
      label: "Year",
      format: fmt.year,
      onInput: (v) => {
        playing = false;
        year = v;
        paint();
      },
    });
    ctx.panel.append(
      panelSection(
        "Building the network",
        ys.el,
        h("button", { class: "btn", onclick: () => ((playing = !playing), year >= maxY && (year = minY)) }, "Play / pause"),
        h("h3", {}, "Built in the last 40 years"),
        listEl,
        para(
          `${fmt.int(dated.length)} of ${fmt.int(data.roads.features.length)} segments can be dated: ${fmt.int(fromField)} from the start-date field of Itiner-e, the rest from the start year of their construction period (for example "Claudius (46 CE)"). ${fmt.int(ended)} segments also have an end date: after it they turn dark red. Undated roads stay as faint grey lines. Dates mean when the road was built or formalised, often from milestones and inscriptions, and are sparse: this is the dated skeleton, not the whole network, and Itiner-e itself is a snapshot of c. 150 CE.`,
        ),
      ),
    );
    listeners = new Listeners(map);
    listeners.on(
      "mousemove",
      (e: maplibregl.MapLayerMouseEvent) => {
        const p = e.features?.[0]?.properties as { n?: string; y0?: number; y1?: number; per?: string } | undefined;
        if (!p || p.y0 === undefined) return ctx.tooltip(null);
        ctx.tooltip(
          `${p.n ?? "Road"}<br><b>${p.per ?? ""}</b><br>${fmt.year(p.y0)}${p.y1 !== undefined ? ` to ${fmt.year(p.y1)}` : ""}`,
          e.originalEvent.clientX,
          e.originalEvent.clientY,
        );
      },
      ctx.glow[1],
    );
    listeners.on("mouseleave", () => ctx.tooltip(null), ctx.glow[1]);
    paint();
    raf = requestAnimationFrame(tick);
  },
  exit(ctx) {
    cancelAnimationFrame(raf);
    listeners?.off();
    ctx.tooltip(null);
    resetRoads(ctx);
  },
};
