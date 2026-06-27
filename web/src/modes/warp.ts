import { CanvasView, easeInOut, project } from "../canvas";
import type { Ctx, Mode } from "../types";
import { citySelect, fmt, h, segmented } from "../ui";
import { cityTip, nearestOnScreen } from "../cityTip";
import { panelSection, para, SPEEDS } from "./common";
import { originLabel, originNode, travelDays } from "./wave";

let view: CanvasView | null = null;

const RAMP = ["#ffffff", "#fff0b8", "#ffd86b", "#f5c04a", "#eea23a", "#e07a2a", "#c95a24", "#a8441f", "#86351c", "#652a18"];

export const warpMode: Mode = {
  id: "warp",
  label: "Time warp",
  key: "4",
  kind: "canvas",
  blurb: "The map bends so that distance from a city equals travel time. Rome pulls Italy in, Britain drifts away.",
  enter(ctx) {
    const { data } = ctx;
    const feats = data.roads.features;
    let geo: Float32Array[] = [];
    let warped: Float32Array[] = [];
    let segT: Float32Array = new Float32Array(0);
    let origin: [number, number] = [0, 0];
    let scale = 1;
    let cityW: { x: number; y: number; gx: number; gy: number; label: string; days: number; id: string }[] = [];
    let morph = 0,
      target = 1,
      last = 0;
    const land = (data.land as { features: { geometry: { coordinates: [number, number][][] } }[] }).features.map((f) =>
      f.geometry.coordinates[0].map(([x, y]) => project(x, y)),
    );

    const compute = (): void => {
      const src = originNode(ctx);
      const days = travelDays(ctx, src);
      const o = data.raw.nodes[src];
      origin = project(o[0], o[1]);
      // scale: geographic units per day, so both states have a similar size
      let sg = 0,
        st = 0;
      for (let v = 0; v < days.length; v += 7) {
        if (!Number.isFinite(days[v])) continue;
        const p = project(data.raw.nodes[v][0], data.raw.nodes[v][1]);
        sg += Math.hypot(p[0] - origin[0], p[1] - origin[1]);
        st += days[v];
      }
      scale = sg / Math.max(st, 1e-6);
      geo = [];
      warped = [];
      segT = new Float32Array(feats.length);
      feats.forEach((f, i) => {
        const c = f.geometry.coordinates;
        const ta = days[data.raw.a[i]],
          tb = days[data.raw.b[i]];
        // orient: coordinates start near node a or node b?
        const na = data.raw.nodes[data.raw.a[i]];
        const startIsA = Math.hypot(c[0][0] - na[0], c[0][1] - na[1]) <= Math.hypot(c[c.length - 1][0] - na[0], c[c.length - 1][1] - na[1]);
        const t0 = startIsA ? ta : tb,
          t1 = startIsA ? tb : ta;
        const L = f.properties.km / data.raw.pass[i] / ctx.state.speed;
        const g = new Float32Array(c.length * 2);
        const w = new Float32Array(c.length * 2);
        let cum = 0;
        const total = f.properties.km || 1;
        for (let k = 0; k < c.length; k++) {
          if (k > 0) cum += Math.hypot((c[k][0] - c[k - 1][0]) * Math.cos((c[k][1] * Math.PI) / 180), c[k][1] - c[k - 1][1]) * 111;
          const fr = Math.min(1, cum / total);
          const t = Math.min(t0 + fr * L, t1 + (1 - fr) * L);
          const p = project(c[k][0], c[k][1]);
          g[2 * k] = p[0];
          g[2 * k + 1] = p[1];
          const dx = p[0] - origin[0],
            dy = p[1] - origin[1];
          const n = Math.hypot(dx, dy) || 1;
          const r = Number.isFinite(t) ? t * scale : n;
          w[2 * k] = origin[0] + (dx / n) * r;
          w[2 * k + 1] = origin[1] + (dy / n) * r;
        }
        segT[i] = Math.min(ta, tb);
        geo.push(g);
        warped.push(w);
      });
      cityW = data.cities
        .filter((c) => c.tier === 1 && Number.isFinite(days[c.node]))
        .map((c) => {
          const p = project(c.lon, c.lat);
          const dx = p[0] - origin[0],
            dy = p[1] - origin[1];
          const n = Math.hypot(dx, dy) || 1;
          const r = days[c.node] * scale;
          return {
            x: origin[0] + (dx / n) * r,
            y: origin[1] + (dy / n) * r,
            gx: p[0],
            gy: p[1],
            label: c.latin,
            days: days[c.node],
            id: c.id,
          };
        });
      title.textContent = `Days from ${originLabel(ctx)}`;
      view?.invalidate();
    };

    const draw = (v: CanvasView, now: number): boolean => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      if (morph !== target) morph = target > morph ? Math.min(target, morph + dt * 0.6) : Math.max(target, morph - dt * 0.6);
      const m = easeInOut(morph);
      const c = v.ctx;
      const { k, tx, ty } = v.view;
      c.fillStyle = "#07080b";
      c.fillRect(0, 0, v.w, v.h);
      // land, fading out as the map warps
      if (m < 1) {
        c.globalAlpha = 1 - m;
        c.fillStyle = "#101218";
        c.beginPath();
        for (const ring of land) {
          ring.forEach(([x, y], i) => (i ? c.lineTo(x * k + tx, y * k + ty) : c.moveTo(x * k + tx, y * k + ty)));
          c.closePath();
        }
        c.fill();
        c.globalAlpha = 1;
      }
      if (m > 0) {
        c.globalAlpha = m;
        c.strokeStyle = "rgba(245,192,74,0.28)";
        c.fillStyle = "rgba(245,192,74,0.75)";
        c.font = "11px Inter, system-ui, sans-serif";
        c.lineWidth = 1;
        const ringDays = ctx.state.speed >= 50 ? [5, 10, 20, 30, 45] : [10, 20, 40, 60, 90, 120];
        for (const d of ringDays) {
          c.beginPath();
          c.arc(origin[0] * k + tx, origin[1] * k + ty, d * scale * k, 0, Math.PI * 2);
          c.stroke();
          c.fillText(`${d} days`, origin[0] * k + tx + 4, origin[1] * k + ty - d * scale * k - 4);
        }
        c.globalAlpha = 1;
      }
      // roads bucketed by colour, two passes for the glow
      c.globalCompositeOperation = "lighter";
      const maxT = 120 / (ctx.state.speed / 30);
      for (const [width, alpha] of [
        [5, 0.07],
        [1.2, 0.8],
      ] as const) {
        c.lineWidth = width;
        c.globalAlpha = alpha;
        for (let b = 0; b < RAMP.length; b++) {
          c.strokeStyle = RAMP[b];
          c.beginPath();
          for (let i = 0; i < geo.length; i++) {
            const t = segT[i];
            const bucket = Number.isFinite(t) ? Math.min(RAMP.length - 1, Math.floor((t / maxT) * RAMP.length)) : RAMP.length - 1;
            if (bucket !== b) continue;
            const g = geo[i],
              w = warped[i];
            for (let j = 0; j < g.length; j += 2) {
              const x = (g[j] + (w[j] - g[j]) * m) * k + tx;
              const y = (g[j + 1] + (w[j + 1] - g[j + 1]) * m) * k + ty;
              if (j) c.lineTo(x, y);
              else c.moveTo(x, y);
            }
          }
          c.stroke();
        }
      }
      c.globalCompositeOperation = "source-over";
      c.globalAlpha = 1;
      c.font = "600 12px Cinzel, serif";
      for (const cw of cityW) {
        const x = (cw.gx + (cw.x - cw.gx) * m) * k + tx,
          y = (cw.gy + (cw.y - cw.gy) * m) * k + ty;
        c.fillStyle = "#ffffff";
        c.beginPath();
        c.arc(x, y, 2.5, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "rgba(255,240,200,0.9)";
        c.fillText(m > 0.5 ? `${cw.label} ${fmt.days(cw.days)}` : cw.label, x + 5, y - 4);
      }
      c.fillStyle = "#ffffff";
      c.beginPath();
      c.arc(origin[0] * k + tx, origin[1] * k + ty, 6, 0, Math.PI * 2);
      c.fill();
      return morph !== target;
    };

    const title = h("h3", {}, "");
    ctx.canvas.hidden = false;
    view = new CanvasView(ctx.canvas, draw);
    const [x0, y0] = project(-10, 56),
      [x1, y1] = project(42, 25);
    view.fit(x0, y0, x1, y1);
    view.onHover = (_wx, _wy, sx, sy) => {
      if (!view) return;
      const m = easeInOut(morph);
      const { k, tx, ty } = view.view;
      const r = ctx.canvas.getBoundingClientRect();
      const hit = nearestOnScreen(
        cityW,
        (cw) => [(cw.gx + (cw.x - cw.gx) * m) * k + tx + r.left, (cw.gy + (cw.y - cw.gy) * m) * k + ty + r.top],
        sx,
        sy,
        24,
      );
      const city = hit && data.cityById.get(hit.id);
      ctx.tooltip(city ? `${cityTip(city)}<br>${fmt.days(hit.days)} from ${originLabel(ctx)}` : null, sx, sy);
    };
    view.onClick = (wx, wy) => {
      // nearest tier-1 city in the current state
      const m = easeInOut(morph);
      let best: string | null = null,
        bd = Infinity;
      for (const cw of cityW) {
        const d = Math.hypot(cw.gx + (cw.x - cw.gx) * m - wx, cw.gy + (cw.y - cw.gy) * m - wy);
        if (d < bd) {
          bd = d;
          best = cw.id;
        }
      }
      if (best && view && bd * view.view.k < 40) {
        ctx.state.origin = best;
        ctx.setHash();
        sel.value = best;
        compute();
      }
    };
    const sel = citySelect(
      data.cities,
      data.cityById.has(ctx.state.origin) ? ctx.state.origin : "roma",
      (id) => {
        ctx.state.origin = id;
        ctx.setHash();
        compute();
      },
      (c) => c.giant,
    );
    ctx.panel.append(
      panelSection(
        "Time-distance cartogram",
        sel,
        segmented(
          SPEEDS.map((s) => ({ value: s.value, label: s.label })),
          String(ctx.state.speed) as never,
          (v) => {
            ctx.state.speed = parseInt(v, 10);
            ctx.setHash();
            compute();
          },
        ),
        segmented(
          [
            { value: "time", label: "Travel time" },
            { value: "geo", label: "Geography" },
          ],
          "time",
          (v) => {
            target = v === "time" ? 1 : 0;
            view?.invalidate();
          },
        ),
        title,
        para(
          "Each road point keeps its direction from the origin but moves to a radius equal to its travel time, from Dijkstra over the road graph. Places behind mountains or at the end of long detours are pushed out; well-connected corridors pull in. Click a city label to make it the centre. Roads only: no sea or river travel, which made many coastal trips much faster.",
        ),
      ),
    );
    compute();
    morph = 0;
    target = 1;
  },
  pickCity(ctx, city) {
    const sel = ctx.panel.querySelector<HTMLSelectElement>("select");
    if (sel) {
      sel.value = city.id;
      sel.dispatchEvent(new Event("change"));
    }
  },
  exit(ctx: Ctx) {
    view?.destroy();
    view = null;
    ctx.tooltip(null);
    ctx.canvas.hidden = true;
  },
};
