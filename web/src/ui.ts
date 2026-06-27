import type { City } from "./data";

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | boolean | EventListener> = {},
  ...children: (Node | string | null | undefined)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === "function") el.addEventListener(k.replace(/^on/, ""), v);
    else if (typeof v === "boolean") {
      if (v) el.setAttribute(k, "");
    } else el.setAttribute(k, String(v));
  }
  for (const c of children) if (c != null) el.append(typeof c === "string" ? document.createTextNode(c) : c);
  return el;
}

export function citySelect(
  cities: City[],
  value: string,
  onChange: (id: string) => void,
  filter?: (c: City) => boolean,
): HTMLSelectElement {
  const sel = h("select", { class: "select" });
  for (const c of [...cities].filter(filter ?? (() => true)).sort((a, b) => a.latin.localeCompare(b.latin))) {
    const o = h("option", { value: c.id }, `${c.latin} (${c.modern})`);
    if (c.id === value) o.selected = true;
    sel.append(o);
  }
  sel.addEventListener("change", () => onChange(sel.value));
  return sel;
}

export function segmented<T extends string>(options: { value: T; label: string }[], value: T, onChange: (v: T) => void): HTMLElement {
  const wrap = h("div", { class: "seg", role: "radiogroup" });
  const render = (cur: T): void => {
    wrap.replaceChildren(
      ...options.map((o) =>
        h(
          "button",
          {
            class: o.value === cur ? "on" : "",
            role: "radio",
            "aria-checked": o.value === cur ? "true" : "false",
            onclick: () => {
              render(o.value);
              onChange(o.value);
            },
          },
          o.label,
        ),
      ),
    );
  };
  render(value);
  return wrap;
}

export function slider(opts: {
  min: number;
  max: number;
  step: number;
  value: number;
  label: string;
  format: (v: number) => string;
  onInput: (v: number) => void;
}): {
  el: HTMLElement;
  set: (v: number) => void;
} {
  const out = h("output", {}, opts.format(opts.value));
  const input = h("input", { type: "range", min: opts.min, max: opts.max, step: opts.step, value: opts.value, "aria-label": opts.label });
  input.addEventListener("input", () => {
    const v = parseFloat(input.value);
    out.textContent = opts.format(v);
    opts.onInput(v);
  });
  const el = h("label", { class: "slider" }, h("span", { class: "slider-head" }, h("span", {}, opts.label), out), input);
  return {
    el,
    set: (v: number) => {
      input.value = String(v);
      out.textContent = opts.format(v);
    },
  };
}

export function stat(label: string, value: string, sub?: string): HTMLElement {
  return h(
    "div",
    { class: "stat" },
    h("div", { class: "stat-v" }, value),
    h("div", { class: "stat-l" }, label),
    sub ? h("div", { class: "stat-s" }, sub) : null,
  );
}

const NS = "http://www.w3.org/2000/svg";
function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

/** Bar chart with log or linear y axis. */
export function barChart(
  values: number[],
  opts: { width?: number; height?: number; log?: boolean; xLabel?: string; yLabel?: string; first?: number },
): SVGSVGElement {
  const W = opts.width ?? 280,
    H = opts.height ?? 120,
    P = { l: 30, r: 6, t: 8, b: 26 };
  const first = opts.first ?? 0;
  const vals = values.slice(first);
  const f = (v: number): number => (opts.log ? Math.log10(Math.max(v, 0) + 1) : v);
  const max = Math.max(...vals.map(f), 1e-9);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img" });
  const bw = (W - P.l - P.r) / vals.length;
  vals.forEach((v, i) => {
    const bh = ((H - P.t - P.b) * f(v)) / max;
    const r = s("rect", { x: P.l + i * bw + 0.5, y: H - P.b - bh, width: Math.max(1, bw - 1), height: bh, class: "bar" });
    const t = s("title", {});
    t.textContent = `${i + first}: ${v}`;
    r.append(t);
    svg.append(r);
    if ((i + first) % (vals.length > 14 ? 4 : 1) === 0) {
      const tx = s("text", { x: P.l + i * bw + bw / 2, y: H - P.b + 11, class: "tick", "text-anchor": "middle" });
      tx.textContent = String(i + first);
      svg.append(tx);
    }
  });
  if (opts.xLabel) {
    const t = s("text", { x: (P.l + W - P.r) / 2, y: H - 3, class: "axis", "text-anchor": "middle" });
    t.textContent = opts.xLabel;
    svg.append(t);
  }
  if (opts.yLabel) {
    const t = s("text", { x: 4, y: P.t + 4, class: "axis" });
    t.textContent = opts.yLabel;
    svg.append(t);
  }
  return svg;
}

/** Line chart for curves on [0,1] x [0,1]; returns a setter for a vertical marker. */
export function curveChart(
  series: { values: number[]; color: string; label: string }[],
  opts: { width?: number; height?: number; xLabel: string; yLabel: string; xMax?: number },
): {
  el: SVGSVGElement;
  mark: (x: number) => void;
} {
  const W = opts.width ?? 280,
    H = opts.height ?? 140,
    P = { l: 30, r: 8, t: 10, b: 28 };
  const xMax = opts.xMax ?? 1;
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img" });
  const X = (x: number): number => P.l + (x / xMax) * (W - P.l - P.r);
  const Y = (y: number): number => H - P.b - y * (H - P.t - P.b);
  for (const g of [0, 0.5, 1]) {
    svg.append(s("line", { x1: P.l, x2: W - P.r, y1: Y(g), y2: Y(g), class: "grid" }));
    const t = s("text", { x: P.l - 4, y: Y(g) + 3, class: "tick", "text-anchor": "end" });
    t.textContent = `${g * 100}%`;
    svg.append(t);
  }
  series.forEach((se, si) => {
    const n = se.values.length - 1;
    const pts = se.values
      .map((v, i) => [i / n, v] as const)
      .filter(([x]) => x <= xMax)
      .map(([x, v]) => `${X(x).toFixed(1)},${Y(v).toFixed(1)}`)
      .join(" ");
    svg.append(s("polyline", { points: pts, fill: "none", stroke: se.color, "stroke-width": 2 }));
    const t = s("text", { x: W - P.r - 2, y: P.t + 10 + si * 12, class: "tick", "text-anchor": "end", fill: se.color });
    t.textContent = se.label;
    svg.append(t);
  });
  const xl = s("text", { x: (P.l + W - P.r) / 2, y: H - 4, class: "axis", "text-anchor": "middle" });
  xl.textContent = opts.xLabel;
  svg.append(xl);
  const yl = s("text", { x: 4, y: P.t - 1, class: "axis" });
  yl.textContent = opts.yLabel;
  svg.append(yl);
  const marker = s("line", { x1: X(0), x2: X(0), y1: P.t, y2: H - P.b, class: "marker" });
  svg.append(marker);
  return {
    el: svg,
    mark: (x: number) => {
      marker.setAttribute("x1", String(X(x)));
      marker.setAttribute("x2", String(X(x)));
    },
  };
}

export const fmt = {
  km: (v: number): string => `${Math.round(v).toLocaleString("en-GB")} km`,
  int: (v: number): string => Math.round(v).toLocaleString("en-GB"),
  pct: (v: number, d = 0): string => `${(v * 100).toFixed(d)}%`,
  days: (v: number): string => (v < 1 ? `${Math.round(v * 24)} h` : `${v.toFixed(v < 10 ? 1 : 0)} days`),
  year: (v: number): string => (v < 0 ? `${-Math.round(v)} BCE` : `${Math.round(v)} CE`),
};
