import { CanvasView } from "../canvas";
import type { Ctx, Mode } from "../types";
import { fmt, segmented } from "../ui";
import { cityTip, nearestOnScreen } from "../cityTip";
import { panelSection, para } from "./common";

let view: CanvasView | null = null;

/** The Tabula Peutingeriana is about 6.7 m by 0.34 m: squash latitude hard, keep longitude. */
const SQUASH = 0.16;
const strip = (lon: number, lat: number): [number, number] => [lon, -(lat - 40) * SQUASH];

function parchment(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#d9c49a");
  g.addColorStop(0.5, "#e8d6ad");
  g.addColorStop(1, "#cdb486");
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  const img = x.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 22;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n * 0.8;
  }
  x.putImageData(img, 0, 0);
  return c;
}

export const peutingerMode: Mode = {
  id: "peutinger",
  label: "Peutinger scroll",
  key: "8",
  kind: "canvas",
  blurb: "Scroll the empire as a long strip, in the manner of the Tabula Peutingeriana.",
  enter(ctx: Ctx) {
    ctx.canvas.hidden = false;
    const { data } = ctx;
    let show: "tabula" | "all" | "antonine" = "tabula";
    const roads = data.roads.features.map((f) => ({ p: f.properties, line: f.geometry.coordinates.map(([x, y]) => strip(x, y)) }));
    const land = (data.land as { features: { geometry: { coordinates: [number, number][][] } }[] }).features.map((f) =>
      f.geometry.coordinates[0].map(([x, y]) => strip(x, y)),
    );
    let paper: HTMLCanvasElement | null = null;

    const draw = (v: CanvasView): void => {
      const c = v.ctx;
      // keep the scroll on the strip, from Lusitania to Mesopotamia
      const [xw] = strip(-11, 0),
        [xe] = strip(46, 0);
      const minTx = -(xe * v.view.k - v.w + (v.w > 720 ? 370 : 16));
      const maxTx = -xw * v.view.k + 16;
      v.view.tx = Math.min(maxTx, Math.max(Math.min(minTx, maxTx), v.view.tx));
      const { k, tx, ty } = v.view;
      if (!paper || paper.width !== Math.round(v.w) || paper.height !== Math.round(v.h))
        paper = parchment(Math.round(v.w), Math.round(v.h));
      c.drawImage(paper, 0, 0, v.w, v.h);
      // sea as the greenish bands of the original, land as lighter parchment
      c.fillStyle = "rgba(120,150,110,0.55)";
      c.fillRect(0, 0, v.w, v.h);
      c.fillStyle = "#e6d3a6";
      c.beginPath();
      for (const ring of land) {
        ring.forEach(([x, y], i) => (i ? c.lineTo(x * k + tx, y * k + ty) : c.moveTo(x * k + tx, y * k + ty)));
        c.closePath();
      }
      c.fill();
      c.strokeStyle = "rgba(90,70,40,0.5)";
      c.lineWidth = 1;
      c.stroke();
      const sel = (p: (typeof roads)[number]["p"]): boolean => (show === "all" ? true : show === "tabula" ? p.tp === 1 : p.ia === 1);
      c.lineCap = "round";
      for (const pass of [0, 1]) {
        c.beginPath();
        for (const r of roads) {
          const on = sel(r.p);
          if ((pass === 1) !== on) continue;
          r.line.forEach(([x, y], i) => (i ? c.lineTo(x * k + tx, y * k + ty) : c.moveTo(x * k + tx, y * k + ty)));
        }
        c.strokeStyle = pass ? "#a3221c" : "rgba(110,80,50,0.22)";
        c.lineWidth = pass ? 1.8 : 0.8;
        c.stroke();
      }
      // cities: little twin-tower vignettes, medallions for the three capitals of the original
      for (const city of data.cities) {
        const [wx, wy] = strip(city.lon, city.lat);
        const x = wx * k + tx,
          y = wy * k + ty;
        if (x < -100 || x > v.w + 100) continue;
        const capital = city.id === "roma" || city.id === "constantinopolis" || city.id === "antiochia";
        if (capital) {
          c.fillStyle = "#c9a227";
          c.strokeStyle = "#5a3a14";
          c.lineWidth = 2;
          c.beginPath();
          c.arc(x, y, 14, 0, Math.PI * 2);
          c.fill();
          c.stroke();
          c.fillStyle = "#5a1a10";
          c.font = "bold 9px Cinzel, serif";
          c.textAlign = "center";
          c.fillText(city.latin.slice(0, 5).toUpperCase(), x, y + 3);
          c.textAlign = "start";
        } else if (city.tier === 1) {
          c.fillStyle = "#b0442a";
          c.fillRect(x - 6, y - 9, 4, 9);
          c.fillRect(x + 2, y - 9, 4, 9);
          c.fillStyle = "#7a2a18";
          c.fillRect(x - 6, y - 11, 4, 2);
          c.fillRect(x + 2, y - 11, 4, 2);
        } else {
          c.fillStyle = "#7a2a18";
          c.fillRect(x - 1.5, y - 1.5, 3, 3);
        }
        c.fillStyle = "#3b2412";
        c.font = `italic ${city.tier === 1 ? 15 : 12}px "IM Fell English", Georgia, serif`;
        if (city.tier === 1 || k > 60) c.fillText(city.latin.toUpperCase(), x + 8, y - (capital ? 16 : 4));
      }
      // progress bar along the strip
      const [ax] = strip(-10, 0),
        [bx] = strip(45, 0);
      const s0 = (-tx / k - ax) / (bx - ax),
        s1 = ((v.w - tx) / k - ax) / (bx - ax);
      c.fillStyle = "rgba(59,36,18,0.25)";
      c.fillRect(20, v.h - 14, v.w - 40, 4);
      c.fillStyle = "#5a1a10";
      c.fillRect(20 + Math.max(0, s0) * (v.w - 40), v.h - 14, Math.max(4, (Math.min(1, s1) - Math.max(0, s0)) * (v.w - 40)), 4);
    };
    view = new CanvasView(ctx.canvas, draw);
    view.wheelPans = true;
    view.onHover = (_wx, _wy, sx, sy) => {
      if (!view) return;
      const { k, tx, ty } = view.view;
      const r = ctx.canvas.getBoundingClientRect();
      const hit = nearestOnScreen(
        data.cities,
        (c) => {
          const [wx, wy] = strip(c.lon, c.lat);
          return [wx * k + tx + r.left, wy * k + ty + r.top];
        },
        sx,
        sy,
        22,
      );
      ctx.tooltip(hit ? cityTip(hit) : null, sx, sy);
    };
    // fit the strip height to the screen, start in the west
    const [, yTop] = strip(0, 58),
      [, yBot] = strip(0, 22);
    const kk = (view.h * 0.9) / (yBot - yTop);
    view.view = { k: kk, tx: -strip(-10, 0)[0] * kk + 20, ty: -yTop * kk + view.h * 0.05 };
    view.invalidate();

    const t = data.metrics.totals;
    ctx.panel.append(
      panelSection(
        "Tabula Peutingeriana",
        segmented(
          [
            { value: "tabula", label: "On the Tabula" },
            { value: "antonine", label: "Antonine Itinerary" },
            { value: "all", label: "All roads" },
          ],
          show,
          (v) => {
            show = v;
            view?.invalidate();
          },
        ),
        para(
          `Scroll with the mouse wheel or trackpad to travel east; drag to move; ctrl + wheel to zoom. The original is a medieval copy of a Roman road map, 6.7 m long and 34 cm high: seas shrink to ribbons and the whole empire fits on a scroll. Here latitude is squashed by a factor of ${Math.round(1 / SQUASH)}. Red roads are the ${fmt.km(t.peutingerKm)} of Itiner-e segments whose itinerary field cites the Tabula. Iberia and most of Britain show none: the westernmost sheet of the scroll is lost, so no Tabula roads survive there. To plan a journey on the Tabula itself, see <a href="https://omnesviae.org">Omnes Viae</a>.`,
        ),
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
