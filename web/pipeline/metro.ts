/**
 * Automatic metro-style schematic of the Roman road network.
 *
 * 1. Stations: the curated cities. Two stations are linked when the shortest road path
 *    between them does not pass through the zone (10 km) of a third station.
 * 2. Lines: greedy chaining of links with the smallest turning angle; a line is named after
 *    the most common named road (Via ..., ... Street) along it when there is one.
 * 3. Layout: iterative relaxation. Each link is pulled to the nearest multiple of 45 degrees
 *    with a compressed length, stations repel each other, and a weak spring keeps them near
 *    their geographic position. Links are then drawn as octilinear polylines (straight,
 *    diagonal, straight).
 */
import type { Graph } from "../src/lib/graph.ts";
import { dijkstra, pathTo } from "../src/lib/graph.ts";
import { resample, type LonLat } from "./geo.ts";

interface SegLike {
  line: LonLat[];
  km: number;
  main: boolean;
  itin: string;
  name: string;
}
interface CityLike {
  id: string;
  latin: string;
  modern: string;
  tier: 1 | 2;
  lon: number;
  lat: number;
  node: number;
}

const K = 32; // points per link polyline, same count in both states so the app can morph
const COS = Math.cos((40 * Math.PI) / 180);
const proj = ([lon, lat]: LonLat): [number, number] => [lon * COS, -lat];
const PALETTE = [
  "#e8b04b",
  "#e0533d",
  "#3fa7d6",
  "#59c36a",
  "#b07cd8",
  "#f28fb1",
  "#2ec4b6",
  "#ff9f1c",
  "#9bc53d",
  "#5bc0eb",
  "#fde74c",
  "#c3423f",
  "#7d8cc4",
  "#a0a4b8",
  "#e55934",
  "#86bbd8",
];

export function buildMetro(opts: {
  G: Graph;
  nodes: LonLat[];
  segs: SegLike[];
  cities: CityLike[];
  log: (...a: unknown[]) => void;
}): unknown {
  const { G, nodes, segs, cities, log } = opts;
  // prefer main roads when routing between stations
  const w = (e: number, wt: number): number => (segs[e].main ? wt : wt * 1.35);

  // station zones
  const zoneOf = new Int32Array(G.n).fill(-1);
  cities.forEach((c, ci) => {
    const sp = dijkstra(G, [c.node], (e) => segs[e].km, 10);
    for (let v = 0; v < G.n; v++) if (sp.dist[v] <= 10) zoneOf[v] = ci;
  });

  interface Link {
    a: number;
    b: number;
    km: number;
    edges: number[];
    nodes: number[];
  }
  const cand: Link[] = [];
  const have = new Set<string>();
  const D = cities.map(() => new Float64Array(cities.length).fill(Infinity));
  cities.forEach((c, ci) => {
    const sp = dijkstra(G, [c.node], w, 1100);
    cities.forEach((d, di) => (D[ci][di] = sp.dist[d.node]));
    cities.forEach((d, di) => {
      if (di <= ci || !Number.isFinite(sp.dist[d.node])) return;
      const p = pathTo(sp, d.node);
      const blocked = p.nodes.some((v) => zoneOf[v] !== -1 && zoneOf[v] !== ci && zoneOf[v] !== di);
      if (blocked) return;
      const key = `${ci}-${di}`;
      if (have.has(key)) return;
      have.add(key);
      cand.push({ a: ci, b: di, km: p.edges.reduce((s, e) => s + segs[e].km, 0), edges: p.edges, nodes: p.nodes });
    });
  });
  // relative neighbourhood graph on road distance: drop A-B when some C is closer to both
  const links = cand.filter((l) => {
    const dab = D[l.a][l.b];
    for (let c = 0; c < cities.length; c++) {
      if (c === l.a || c === l.b) continue;
      if (Math.max(D[l.a][c], D[c][l.b]) < dab * 0.92) return false;
    }
    return true;
  });
  log(`metro: ${cities.length} stations, ${cand.length} candidate links, ${links.length} kept`);

  // geographic polyline of each link, oriented a -> b
  const geoLine = (l: Link): LonLat[] => {
    const out: LonLat[] = [];
    l.edges.forEach((e, i) => {
      const from = l.nodes[i];
      let line = segs[e].line;
      const d0 = Math.hypot(line[0][0] - nodes[from][0], line[0][1] - nodes[from][1]);
      const d1 = Math.hypot(line[line.length - 1][0] - nodes[from][0], line[line.length - 1][1] - nodes[from][1]);
      if (d1 < d0) line = line.slice().reverse();
      out.push(...(out.length ? line.slice(1) : line));
    });
    return out.length >= 2
      ? out
      : [
          [cities[l.a].lon, cities[l.a].lat],
          [cities[l.b].lon, cities[l.b].lat],
        ];
  };

  // ---- lines: greedy chaining by smallest turn
  const pos0 = cities.map((c) => proj([c.lon, c.lat]));
  const incident: number[][] = cities.map(() => []);
  links.forEach((l, i) => {
    incident[l.a].push(i);
    incident[l.b].push(i);
  });
  const lineOf = new Int32Array(links.length).fill(-1);
  const dir = (from: number, to: number): [number, number] => {
    const dx = pos0[to][0] - pos0[from][0],
      dy = pos0[to][1] - pos0[from][1];
    const n = Math.hypot(dx, dy) || 1;
    return [dx / n, dy / n];
  };
  const other = (l: Link, s: number): number => (l.a === s ? l.b : l.a);
  const lines: { id: number; links: number[]; stations: number[]; name: string; color: string }[] = [];
  const order = links.map((_, i) => i).sort((x, y) => links[y].km - links[x].km);
  for (const start of order) {
    if (lineOf[start] !== -1) continue;
    const id = lines.length;
    lineOf[start] = id;
    const seq = [start];
    const stations = [links[start].a, links[start].b];
    // extend at the tail, then at the head
    for (const atEnd of [true, false]) {
      for (;;) {
        const s = atEnd ? stations[stations.length - 1] : stations[0];
        const prev = atEnd ? stations[stations.length - 2] : stations[1];
        const din = dir(prev, s);
        let best = -1,
          bestCos = Math.cos((55 * Math.PI) / 180);
        for (const li of incident[s]) {
          if (lineOf[li] !== -1) continue;
          const o = other(links[li], s);
          if (stations.includes(o)) continue;
          const dout = dir(s, o);
          const c = din[0] * dout[0] + din[1] * dout[1];
          if (c > bestCos) {
            bestCos = c;
            best = li;
          }
        }
        if (best === -1) break;
        lineOf[best] = id;
        const o = other(links[best], s);
        if (atEnd) {
          seq.push(best);
          stations.push(o);
        } else {
          seq.unshift(best);
          stations.unshift(o);
        }
      }
    }
    // name: most frequent named road along the line
    const counts = new Map<string, number>();
    for (const li of seq)
      for (const e of links[li].edges) {
        const names =
          `${segs[e].itin}, ${segs[e].name}`.match(
            /Via [A-Z][a-z]+(?: (?:Augusta|Traiana|Nova|Militaris|Maris|Publica|Herculia|Severiana|Claudia))?|[A-Z][a-z]+ Street|Limesweg|Chauss[ée]e Brunehaut/g,
          ) ?? [];
        for (const nm of names) counts.set(nm, (counts.get(nm) ?? 0) + segs[e].km);
      }
    const named = [...counts.entries()].sort((x, y) => y[1] - x[1])[0];
    lines.push({
      id,
      links: seq,
      stations,
      name:
        named && named[1] > 0.4 * seq.reduce((s, li) => s + links[li].km, 0)
          ? named[0]
          : `${cities[stations[0]].latin} to ${cities[stations[stations.length - 1]].latin}`,
      color: "",
    });
  }
  const colorByName = new Map<string, string>();
  let ci = 0;
  for (const l of [...lines].sort((x, y) => y.links.length - x.links.length)) {
    const key = l.name.includes(" to ") ? `#${l.id}` : l.name;
    if (!colorByName.has(key)) colorByName.set(key, PALETTE[ci++ % PALETTE.length]);
    l.color = colorByName.get(key)!;
  }
  log(
    `metro: ${lines.length} lines, named: ${lines
      .filter((l) => !l.name.includes(" to "))
      .map((l) => l.name)
      .join(", ")}`,
  );

  // ---- layout
  const pos = pos0.map((p) => [p[0], p[1]] as [number, number]);
  const lenOf = (l: Link): number => (0.55 * Math.pow(l.km, 0.62)) / 10; // compressed, in degree-like units
  const OCT = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4);
  const MIN_D = 1.6;
  for (let it = 0; it < 1500; it++) {
    const step = 0.25 * (1 - it / 1600);
    const force = pos.map(() => [0, 0] as [number, number]);
    for (const l of links) {
      const dx = pos[l.b][0] - pos[l.a][0],
        dy = pos[l.b][1] - pos[l.a][1];
      const ang = Math.atan2(dy, dx);
      let bestA = 0,
        bestD = Infinity;
      for (const o of OCT) {
        const d = Math.abs(Math.atan2(Math.sin(ang - o), Math.cos(ang - o)));
        if (d < bestD) {
          bestD = d;
          bestA = o;
        }
      }
      const L = Math.max(MIN_D, lenOf(l));
      const tx = Math.cos(bestA) * L,
        ty = Math.sin(bestA) * L;
      const fx = (tx - dx) / 2,
        fy = (ty - dy) / 2;
      force[l.a][0] -= fx;
      force[l.a][1] -= fy;
      force[l.b][0] += fx;
      force[l.b][1] += fy;
    }
    for (let i = 0; i < pos.length; i++)
      for (let j = i + 1; j < pos.length; j++) {
        const dx = pos[j][0] - pos[i][0],
          dy = pos[j][1] - pos[i][1];
        const d = Math.hypot(dx, dy) || 1e-3;
        if (d < MIN_D * 1.4) {
          const f = (MIN_D * 1.4 - d) / d / 2;
          force[i][0] -= dx * f;
          force[i][1] -= dy * f;
          force[j][0] += dx * f;
          force[j][1] += dy * f;
        }
      }
    for (let i = 0; i < pos.length; i++) {
      force[i][0] += (pos0[i][0] - pos[i][0]) * 0.02;
      force[i][1] += (pos0[i][1] - pos[i][1]) * 0.02;
      pos[i][0] += force[i][0] * step;
      pos[i][1] += force[i][1] * step;
    }
  }

  // octilinear polyline between two points: straight half, diagonal, straight half
  const octi = (p: [number, number], q: [number, number]): [number, number][] => {
    const dx = q[0] - p[0],
      dy = q[1] - p[1];
    const ax = Math.abs(dx),
      ay = Math.abs(dy);
    const sx = Math.sign(dx),
      sy = Math.sign(dy);
    if (ax < 1e-6 || ay < 1e-6 || Math.abs(ax - ay) < 1e-6) return [p, q];
    if (ax > ay) {
      const h = (ax - ay) / 2;
      return [p, [p[0] + sx * h, p[1]], [q[0] - sx * h, q[1]], q];
    }
    const h = (ay - ax) / 2;
    return [p, [p[0], p[1] + sy * h], [q[0], q[1] - sy * h], q];
  };
  const r = (x: number): number => +x.toFixed(3);
  return {
    stations: cities.map((c, i) => ({
      id: c.id,
      latin: c.latin,
      modern: c.modern,
      tier: c.tier,
      geo: [c.lon, c.lat],
      sch: [r(pos[i][0]), r(pos[i][1])],
    })),
    links: links.map((l, i) => ({
      a: l.a,
      b: l.b,
      km: Math.round(l.km),
      line: lineOf[i],
      geo: resample(geoLine(l), K).map((p) => [r(p[0]), r(p[1])]),
      sch: resample(octi(pos[l.a], pos[l.b]) as LonLat[], K).map((p) => [r(p[0]), r(p[1])]),
      oct: octi(pos[l.a], pos[l.b]).map((p) => [r(p[0]), r(p[1])]),
    })),
    lines: lines.map((l) => ({ id: l.id, name: l.name, color: l.color, stations: l.stations })),
  };
}
