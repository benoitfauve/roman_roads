import type { Map as MLMap } from "maplibre-gl";
import { loadHarvard } from "../data";
import { addGlow, createMap, GOLD, onceLoaded, setGlowPaint } from "../map";
import { addBasemaps } from "../layers";
import type { Mode } from "../types";
import { fmt, h, segmented, stat } from "../ui";
import { panelSection, para, resetRoads } from "./common";

const SILVER = "#9fd3ff";
let map2: MLMap | null = null;
let wrap: HTMLElement | null = null;
let cleanup: (() => void) | null = null;

export const compareMode: Mode = {
  id: "compare",
  label: "2008 vs 2025",
  key: "2",
  kind: "map",
  blurb: "Swipe between the 2008 Harvard / DARMC network and the 2025 Itiner-e network.",
  async enter(ctx) {
    resetRoads(ctx);
    const t = ctx.data.metrics.totals;
    const host = ctx.map.getContainer().parentElement!;
    wrap = h("div", { class: "compare-wrap" });
    const c2 = h("div", { class: "compare-map" });
    const handle = h(
      "div",
      { class: "compare-handle", role: "slider", "aria-label": "Swipe position", tabindex: 0 },
      h("span", {}, "2008"),
      h("span", {}, "2025"),
    );
    wrap.append(c2, handle);
    host.append(wrap);
    map2 = createMap(c2, ctx.data);
    const m2 = map2;
    m2.setPadding(ctx.map.getPadding());
    m2.jumpTo({ center: ctx.map.getCenter(), zoom: ctx.map.getZoom(), bearing: ctx.map.getBearing(), pitch: ctx.map.getPitch() });
    const [hv] = await Promise.all([loadHarvard(), onceLoaded(m2)]);
    if (map2 !== m2) return;
    m2.addSource("harvard", { type: "geojson", data: hv as never });
    addGlow(m2, "harvard", "hv", SILVER);
    // same basemap as the main map, and the same padding so both centres line up
    addBasemaps(m2, "hv-glow-0", ctx.layers.basemap, ctx.layers.opacity);
    ctx.layers.mirrors.add(m2);
    m2.setPadding(ctx.map.getPadding());

    let x = 0.5;
    const setX = (f: number): void => {
      x = Math.min(0.98, Math.max(0.02, f));
      c2.style.clipPath = `inset(0 ${(1 - x) * 100}% 0 0)`;
      handle.style.left = `${x * 100}%`;
    };
    setX(0.5);
    let dragging = false;
    handle.addEventListener("pointerdown", (e) => {
      dragging = true;
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener("pointermove", (e) => {
      if (dragging) setX(e.clientX / host.clientWidth);
    });
    handle.addEventListener("pointerup", () => (dragging = false));
    handle.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") setX(x - 0.05);
      if (e.key === "ArrowRight") setX(x + 0.05);
    });

    // two-way camera sync
    let syncing = false;
    const sync = (from: MLMap, to: MLMap) => () => {
      if (syncing) return;
      syncing = true;
      to.jumpTo({
        center: from.getCenter(),
        zoom: from.getZoom(),
        bearing: from.getBearing(),
        pitch: from.getPitch(),
        padding: from.getPadding(),
      });
      syncing = false;
    };
    const a = sync(ctx.map, m2),
      b = sync(m2, ctx.map);
    ctx.map.on("move", a);
    m2.on("move", b);
    cleanup = () => {
      ctx.map.off("move", a);
      m2.off("move", b);
    };

    const matchLegend = h(
      "div",
      { class: "legend compact" },
      ...(
        [
          [GOLD, `same road, within 3 km of a 2008 line (${fmt.km(t.sameKm)})`],
          ["#ff6bd6", `same road shifted 3 to 8 km, same direction (${fmt.km(t.shiftedKm)})`],
          ["#ff3b30", `new: no 2008 road within 8 km (${fmt.km(t.newKm)})`],
        ] as [string, string][]
      ).map(([c, l]) => h("div", { class: "legend-row" }, h("span", { class: "swatch", style: `background:${c}` }), l)),
    );
    matchLegend.hidden = true;
    const applyHighlight = (v: string): void => {
      setGlowPaint(ctx.map, ctx.glow, "line-color", v === "new" ? ["match", ["get", "nw"], 2, "#ff3b30", 1, "#ff6bd6", GOLD] : GOLD);
      matchLegend.hidden = v !== "new";
    };
    ctx.panel.append(
      panelSection(
        "Two datasets, 17 years apart",
        h(
          "div",
          { class: "stats" },
          stat("2008 (left)", fmt.km(t.harvardKm), `${fmt.int(t.harvardLines)} lines`),
          stat("2025 (right)", fmt.km(t.itinereKm), `${fmt.int(t.itinereSegments)} segments`),
          stat("new in 2025", fmt.km(t.newKm), "no 2008 road within 8 km"),
        ),
        segmented(
          [
            { value: "plain", label: "Plain" },
            { value: "new", label: "Same, shifted or new" },
          ],
          "plain",
          applyHighlight,
        ),
        matchLegend,
        para(
          "Drag the handle. Left: DARMC 2008, digitised from the Barrington Atlas (CC BY-NC 3.0). Right: Itiner-e 2025 (CC BY 4.0). <em>Same, shifted or new</em> samples each 2025 road every kilometre: <b>same</b> when a 2008 line passes within 3 km, <b>shifted</b> when the nearest 2008 line is 3 to 8 km away but runs in the same direction (within 25 degrees), <b>new</b> otherwise. The shifted class exists because the 2008 lines can be several km off (see below); a plain distance threshold would call those roads new.",
        ),
        para(
          "<b>How well do they line up?</b> Switch on <em>2008 roads</em> and a basemap (bottom left), then zoom in on a city. The 2008 lines were traced from the Barrington Atlas at 1:500,000 to 1:1,000,000, where 1 mm of paper is 0.5 to 1 km on the ground; its own notes say it is not meant for high-resolution analysis. Measured junction offsets from city positions: Chartres 4.4 km in 2008 vs 0.0 km in 2025, Paris 3.8 vs 0.8, Bordeaux 5.6 vs 0.2. The offsets point in random directions, so this is precision of the source, not a projection error. Itiner-e is better but not exact either: only 2.7% of its roads are <em>certain</em> (within 50 to 200 m); hover a road to see where it comes from.",
        ),
      ),
    );
  },
  exit(ctx) {
    if (map2) ctx.layers.mirrors.delete(map2);
    cleanup?.();
    cleanup = null;
    map2?.remove();
    map2 = null;
    wrap?.remove();
    wrap = null;
    resetRoads(ctx);
  },
};
