import { GLOW_PASSES, setGlowPaint } from "../map";
import type { Mode } from "../types";
import { fmt, segmented, stat, h } from "../ui";
import { panelSection, para, resetRoads } from "./common";

type Show = "all" | "main" | "certainty";

export const glowMode: Mode = {
  id: "glow",
  label: "Glow",
  key: "1",
  kind: "map",
  blurb: "The phase 1 neon look, live in WebGL. Zoom from the empire down to a single road.",
  enter(ctx) {
    resetRoads(ctx);
    const t = ctx.data.metrics.totals;
    const apply = (v: Show): void => {
      resetRoads(ctx);
      if (v === "main") for (const id of ctx.glow) ctx.map.setFilter(id, ["==", ["get", "m"], 1]);
      if (v === "certainty")
        setGlowPaint(ctx.map, ctx.glow, "line-opacity", (i: number) => [
          "match",
          ["get", "c"],
          0,
          Math.min(1, GLOW_PASSES[i].opacity * 1.6),
          1,
          GLOW_PASSES[i].opacity * 0.55,
          GLOW_PASSES[i].opacity * 0.25,
        ]);
    };
    ctx.panel.append(
      panelSection(
        "Itiner-e, c. 150 CE",
        h(
          "div",
          { class: "stats" },
          stat("roads", fmt.km(t.itinereKm)),
          stat("segments", fmt.int(t.itinereSegments)),
          stat("located with certainty", fmt.pct(t.certainKm / t.itinereKm, 1)),
        ),
        segmented<Show>(
          [
            { value: "all", label: "All roads" },
            { value: "main", label: "Main only" },
            { value: "certainty", label: "By certainty" },
          ],
          "all",
          apply,
        ),
        para(
          "Four line passes per road, from wide and faint to thin and bright, the same trick as the Matplotlib version but redrawn on every frame. <em>By certainty</em> dims what is conjectured and fades what is hypothetical.",
        ),
      ),
    );
  },
  exit(ctx) {
    resetRoads(ctx);
  },
};
