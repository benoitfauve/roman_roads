import { CanvasView, easeInOut, project } from "../canvas";
import { loadMetro, type Metro } from "../data";
import type { Ctx, Mode } from "../types";
import { h, segmented } from "../ui";
import { cityTip, nearestOnScreen } from "../cityTip";
import { panelSection, para } from "./common";

let view: CanvasView | null = null;

export const metroMode: Mode = {
  id: "metro",
  label: "Metro map",
  key: "5",
  kind: "canvas",
  blurb: "An automatic subway diagram of the empire, morphing from real geography to an octilinear schematic.",
  async enter(ctx: Ctx) {
    ctx.canvas.hidden = false;
    const metro: Metro = await loadMetro();
    let morph = 0,
      target = 1,
      last = 0;
    let highlight = -1;
    const geo = metro.links.map((l) => l.geo.map(([x, y]) => project(x, y)));
    const stGeo = metro.stations.map((s) => project(s.geo[0], s.geo[1]));
    const degree = metro.stations.map(() => 0);
    for (const l of metro.links) {
      degree[l.a]++;
      degree[l.b]++;
    }

    const draw = (v: CanvasView, now: number): boolean => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      if (morph !== target) morph = target > morph ? Math.min(target, morph + dt * 0.55) : Math.max(target, morph - dt * 0.55);
      const m = easeInOut(morph);
      const c = v.ctx;
      const { k, tx, ty } = v.view;
      c.fillStyle = m > 0.5 ? "#0b0d12" : "#07080b";
      c.fillRect(0, 0, v.w, v.h);
      c.lineCap = "round";
      c.lineJoin = "round";
      const lw = Math.max(3, Math.min(9, k * 0.35));
      metro.links.forEach((l, i) => {
        const line = metro.lines[l.line];
        const dim = highlight !== -1 && highlight !== l.line;
        c.strokeStyle = line.color;
        c.globalAlpha = dim ? 0.15 : 1;
        c.lineWidth = lw;
        c.beginPath();
        if (m >= 0.999) {
          l.oct.forEach(([x, y], j) => (j ? c.lineTo(x * k + tx, y * k + ty) : c.moveTo(x * k + tx, y * k + ty)));
        } else {
          const g = geo[i];
          for (let j = 0; j < g.length; j++) {
            const x = (g[j][0] + (l.sch[j][0] - g[j][0]) * m) * k + tx;
            const y = (g[j][1] + (l.sch[j][1] - g[j][1]) * m) * k + ty;
            if (j) c.lineTo(x, y);
            else c.moveTo(x, y);
          }
        }
        c.stroke();
      });
      c.globalAlpha = 1;
      metro.stations.forEach((s, i) => {
        if (degree[i] === 0) return;
        const x = (stGeo[i][0] + (s.sch[0] - stGeo[i][0]) * m) * k + tx;
        const y = (stGeo[i][1] + (s.sch[1] - stGeo[i][1]) * m) * k + ty;
        const big = degree[i] >= 3;
        c.fillStyle = "#ffffff";
        c.strokeStyle = "#0b0d12";
        c.lineWidth = 2;
        c.beginPath();
        c.arc(x, y, big ? lw * 0.95 : lw * 0.6, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        if (s.tier === 1 || k > 40) {
          c.font = `${s.tier === 1 ? "600 " : ""}${s.tier === 1 ? 13 : 11}px Inter, system-ui, sans-serif`;
          c.fillStyle = "#e9edf5";
          c.strokeStyle = "rgba(11,13,18,0.9)";
          c.lineWidth = 3;
          c.strokeText(s.latin, x + lw + 3, y + 4);
          c.fillText(s.latin, x + lw + 3, y + 4);
        }
      });
      return morph !== target;
    };
    view = new CanvasView(ctx.canvas, draw);
    view.onHover = (_wx, _wy, sx, sy) => {
      if (!view) return;
      const m = easeInOut(morph);
      const { k, tx, ty } = view.view;
      const r = ctx.canvas.getBoundingClientRect();
      const idx = metro.stations.map((_, i) => i).filter((i) => degree[i] > 0);
      const hit = nearestOnScreen(
        idx,
        (i) => [
          (stGeo[i][0] + (metro.stations[i].sch[0] - stGeo[i][0]) * m) * k + tx + r.left,
          (stGeo[i][1] + (metro.stations[i].sch[1] - stGeo[i][1]) * m) * k + ty + r.top,
        ],
        sx,
        sy,
      );
      const s = hit === null ? null : metro.stations[hit];
      const lines = s ? [...new Set(metro.links.filter((l) => l.a === hit || l.b === hit).map((l) => metro.lines[l.line].name))] : [];
      ctx.tooltip(
        s
          ? `${cityTip({ ...s, pleiades: ctx.data.cityById.get(s.id)?.pleiades })}<br><span class="muted">${lines.join(", ")}</span>`
          : null,
        sx,
        sy,
      );
    };
    const xs = metro.stations.flatMap((s, i) => [s.sch[0], stGeo[i][0]]);
    const ys = metro.stations.flatMap((s, i) => [s.sch[1], stGeo[i][1]]);
    view.fit(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), 60);

    const named = metro.lines.filter((l) => !l.name.includes(" to "));
    const byName = new Map<string, number[]>();
    for (const l of metro.lines) byName.set(l.name, [...(byName.get(l.name) ?? []), l.id]);
    const legend = h(
      "div",
      { class: "legend" },
      ...[...byName.entries()]
        .sort((a, b) => Number(a[0].includes(" to ")) - Number(b[0].includes(" to ")) || a[0].localeCompare(b[0]))
        .map(([name, ids]) =>
          h(
            "button",
            {
              class: "legend-row",
              onmouseenter: () => ((highlight = ids[0]), view?.invalidate()),
              onmouseleave: () => ((highlight = -1), view?.invalidate()),
              onfocus: () => ((highlight = ids[0]), view?.invalidate()),
              onblur: () => ((highlight = -1), view?.invalidate()),
            },
            h("span", { class: "swatch", style: `background:${metro.lines[ids[0]].color}` }),
            name,
          ),
        ),
    );
    ctx.panel.append(
      panelSection(
        "Viae Romanae, schematic",
        segmented(
          [
            { value: "sch", label: "Schematic" },
            { value: "geo", label: "Geography" },
          ],
          "sch",
          (v) => {
            target = v === "sch" ? 1 : 0;
            view?.invalidate();
          },
        ),
        para(
          `Generated, not drawn: ${metro.stations.length} cities, ${metro.links.length} links, ${metro.lines.length} lines (${named.length} carry a real road name from Itiner-e). Two cities are linked when the shortest road between them does not pass through a third (relative neighbourhood graph). Links are chained into lines by the smallest turn, then a relaxation pulls every link to a multiple of 45 degrees while stations repel each other. Inspired by Sasha Trubetskoy's hand-drawn map (2017).`,
        ),
        legend,
      ),
    );
  },
  exit(ctx) {
    view?.destroy();
    view = null;
    ctx.tooltip(null);
    ctx.canvas.hidden = true;
  },
};
