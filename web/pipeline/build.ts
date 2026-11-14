/**
 * Data pipeline: raw datasets in ../data -> compact JSON in public/data for the app.
 *
 * Inputs (download with web/scripts/download-data.sh):
 *   data/itinere/itinere_roads.geojson   Itiner-e static 2024 (Zenodo 10.5281/zenodo.17122148), CC BY 4.0
 *   data/harvard/roman_roads_v2008.*     DARMC 2008 (Harvard Dataverse 10.7910/DVN/TI0KAU), CC BY-NC 3.0
 *   data/pleiades/pleiades-places-latest.csv.gz   Pleiades places, CC BY 3.0
 *   data/naturalearth/ne_50m_land.geojson         Natural Earth, public domain
 *
 * Run: npm run data
 */
import { createReadStream, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createGunzip } from "node:zlib";
import { createInterface } from "node:readline";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import proj4 from "proj4";
import * as shapefile from "shapefile";
import { haversineKm, polylineKm, PointGrid, resample, round, type LonLat } from "./geo.ts";
import { CITY_SEEDS } from "./cities.ts";
import { brandes, dijkstra, Graph, pathTo, rng, UnionFind } from "../src/lib/graph.ts";
import { buildMetro } from "./metro.ts";
import { periodStartYear } from "./dates.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA = resolve(HERE, "../../data");
const OUT = resolve(HERE, "../public/data");
mkdirSync(OUT, { recursive: true });

const t0 = Date.now();
const log = (...a: unknown[]): void => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
// Output geometry is the source geometry: no simplification, 6 decimals (about 0.1 m), so roads
// line up with satellite basemaps at any zoom. Checked by scripts/check_web_geometry.py.
const DIGITS = 6;
const write = (name: string, obj: unknown): void => {
  const s = JSON.stringify(obj);
  writeFileSync(resolve(OUT, name), s);
  log(`wrote ${name} ${(s.length / 1e6).toFixed(2)} MB`);
};

// ---------------------------------------------------------------- Itiner-e
proj4.defs("EPSG:3395", "+proj=merc +lon_0=0 +k=1 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs");
const fromMerc = proj4("EPSG:3395", "WGS84");

interface RawFeature {
  properties: Record<string, string | number | null>;
  geometry: { type: string; coordinates: number[][][] };
}

const itRaw = JSON.parse(readFileSync(resolve(DATA, "itinere/itinere_roads.geojson"), "utf8")) as {
  features: RawFeature[];
};
log(`Itiner-e: ${itRaw.features.length} features`);

interface Seg {
  line: LonLat[]; // full resolution, WGS84
  km: number;
  main: boolean;
  cert: 0 | 1 | 2; // 0 certain, 1 conjectured, 2 hypothetical
  name: string;
  itin: string;
  pass: number;
  slope: number; // average slope in degrees (Itiner-e Avg_Slope)
  y0: number | null;
  y1: number | null;
  y0src: number; // 0 Lower_Date field, 1 parsed from the construction period, -1 undated
  period: string | null;
}

const CERT: Record<string, 0 | 1 | 2> = { Certain: 0, Conjectured: 1, Hypothetical: 2 };
const segs: Seg[] = [];
for (const f of itRaw.features) {
  const p = f.properties;
  // every feature is a single-part MultiLineString in this release; join parts defensively
  const line: LonLat[] = [];
  for (const part of f.geometry.coordinates)
    for (const c of part) {
      const [lon, lat] = fromMerc.forward([c[0], c[1]]);
      line.push([lon, lat]);
    }
  const date = (v: unknown): number | null => (typeof v === "number" && v !== 9999 ? v : null);
  segs.push({
    line,
    km: polylineKm(line),
    main: p.Type === "Main Road",
    cert: CERT[String(p.Segment_s)] ?? 1,
    name: String(p.Name ?? ""),
    itin: String(p.Itinerary ?? ""),
    pass: typeof p.passabilit === "number" && p.passabilit > 0 ? p.passabilit : 1,
    slope: typeof p.Avg_Slope === "number" ? p.Avg_Slope : 0,
    y0: date(p.Lower_Date),
    y0src: date(p.Lower_Date) !== null ? 0 : periodStartYear((p.Cons_per_e as string | null) ?? null) !== null ? 1 : -1,
    y1: date(p.Upper_Date),
    period: (p.Cons_per_e as string | null) ?? null,
  });
}
const itKm = segs.reduce((s, x) => s + x.km, 0);
log(`Itiner-e total ${itKm.toFixed(0)} km`);

// ---------------------------------------------------------------- graph (snap endpoints)
// Road ends closer than 20 m become one junction. The source draws junctions as shared end points,
// but a few are missed by metres (13 m at Singidunum, which 1 m would cut off the Danube road);
// 150 m also merged ends that may be separate on purpose. Notebook 02 measures the gaps.
const SNAP_KM = 0.02;
const nodeGrid = new PointGrid<number>(0.01);
const nodes: LonLat[] = [];
function nodeFor(p: LonLat): number {
  const hit = nodeGrid.nearest(p, SNAP_KM);
  if (hit) return hit.v;
  nodes.push(p);
  nodeGrid.add(p, nodes.length - 1);
  return nodes.length - 1;
}
const ea: number[] = [],
  eb: number[] = [];
for (const s of segs) {
  ea.push(nodeFor(s.line[0]));
  eb.push(nodeFor(s.line[s.line.length - 1]));
}

// T-junctions: a dangling endpoint that touches the interior of another road is split there.
{
  const deg = new Int32Array(nodes.length);
  for (let i = 0; i < ea.length; i++) {
    deg[ea[i]]++;
    deg[eb[i]]++;
  }
  const vgrid = new PointGrid<[number, number]>(0.01);
  segs.forEach((s, si) => s.line.forEach((p, k) => k > 0 && k < s.line.length - 1 && vgrid.add(p, [si, k])));
  const splits = new Map<number, { k: number; node: number }[]>();
  for (let v = 0; v < nodes.length; v++) {
    if (deg[v] !== 1) continue;
    const hit = vgrid.nearest(nodes[v], SNAP_KM);
    if (!hit) continue;
    const [si, k] = hit.v;
    if (ea[si] === v || eb[si] === v) continue;
    if (!splits.has(si)) splits.set(si, []);
    splits.get(si)!.push({ k, node: v });
  }
  let added = 0;
  for (const [si, list] of splits) {
    list.sort((x, y) => x.k - y.k);
    const s = segs[si];
    const endNode = eb[si];
    let start = 0;
    let prevNode = ea[si];
    const pieces: { line: LonLat[]; a: number; b: number }[] = [];
    for (const { k, node } of list) {
      if (k <= start) continue;
      pieces.push({ line: s.line.slice(start, k + 1), a: prevNode, b: node });
      start = k;
      prevNode = node;
    }
    pieces.push({ line: s.line.slice(start), a: prevNode, b: endNode });
    // first piece replaces the original segment, the rest are appended with the same attributes
    pieces.forEach((pc, j) => {
      const ns: Seg = { ...s, line: pc.line, km: polylineKm(pc.line) };
      if (j === 0) {
        segs[si] = ns;
        ea[si] = pc.a;
        eb[si] = pc.b;
      } else {
        segs.push(ns);
        ea.push(pc.a);
        eb.push(pc.b);
        added++;
      }
    });
  }
  log(`T-junction splits: ${splits.size} segments split, ${added} pieces added`);
}

const effKm = segs.map((s) => s.km / s.pass);
const G = new Graph({ nodeCount: nodes.length, a: ea, b: eb, w: effKm });
log(`graph: ${G.n} nodes, ${G.m} edges`);

const uf = new UnionFind(G.n);
for (let i = 0; i < G.m; i++) uf.union(ea[i], eb[i]);
const compSize = new Map<number, number>();
for (let v = 0; v < G.n; v++) compSize.set(uf.find(v), (compSize.get(uf.find(v)) ?? 0) + 1);
const comps = [...compSize.values()].sort((x, y) => y - x);
const giantRoot = [...compSize.entries()].sort((x, y) => y[1] - x[1])[0][0];
log(
  `components: ${comps.length}, largest ${comps[0]} nodes (${((100 * comps[0]) / G.n).toFixed(1)}%), next ${comps.slice(1, 6).join(", ")}`,
);

// ---------------------------------------------------------------- cities from Pleiades
interface PleiadesRow {
  id: string;
  title: string;
  lon: number;
  lat: number;
}
async function readPleiades(): Promise<PleiadesRow[]> {
  const rows: PleiadesRow[] = [];
  const rl = createInterface({ input: createReadStream(resolve(DATA, "pleiades/pleiades-places-latest.csv.gz")).pipe(createGunzip()) });
  let header: string[] | null = null;
  let buf = "";
  for await (const line of rl) {
    buf = buf ? `${buf}\n${line}` : line;
    if ((buf.match(/"/g)?.length ?? 0) % 2 === 1) continue; // quoted field spans lines
    const cells = parseCsvLine(buf);
    buf = "";
    if (!header) {
      header = cells;
      continue;
    }
    const get = (k: string): string => cells[header!.indexOf(k)] ?? "";
    const lat = parseFloat(get("reprLat")),
      lon = parseFloat(get("reprLong"));
    if (Number.isFinite(lat) && Number.isFinite(lon)) rows.push({ id: get("id"), title: get("title"), lon, lat });
  }
  return rows;
}
function parseCsvLine(s: string): string[] {
  const out: string[] = [];
  let cur = "",
    q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

const pleiades = await readPleiades();
log(`Pleiades: ${pleiades.length} located places`);
const nodeGridCoarse = new PointGrid<number>(0.3);
nodes.forEach((p, i) => nodeGridCoarse.add(p, i));

interface City {
  id: string;
  latin: string;
  modern: string;
  tier: 1 | 2;
  lon: number;
  lat: number;
  node: number;
  snapKm: number;
  pleiades: string | null;
  giant: boolean;
}
const cities: City[] = [];
for (const c of CITY_SEEDS) {
  const pref = c.pleiades.toLowerCase();
  let best: PleiadesRow | null = c.pid ? (pleiades.find((r) => r.id === c.pid) ?? null) : null,
    bestKm = 60;
  if (c.pid && !best) log(`  city ${c.id}: Pleiades id ${c.pid} not found`);
  for (const r of best ? [] : pleiades) {
    const names = r.title
      .toLowerCase()
      .split("/")
      .map((x) => x.trim());
    if (!names.some((n) => n === pref || n.split(/[ ,()]+/).includes(pref) || n.startsWith(pref))) continue;
    const km = haversineKm(c.near, [r.lon, r.lat]);
    if (km < bestKm) {
      bestKm = km;
      best = r;
    }
  }
  const pos: LonLat = best ? [best.lon, best.lat] : c.near;
  const hit = nodeGridCoarse.nearest(pos, 30);
  if (!hit) {
    log(`  city ${c.id}: no road node within 30 km, skipped`);
    continue;
  }
  if (!best) log(`  city ${c.id}: no Pleiades match, using approximate position`);
  cities.push({
    id: c.id,
    latin: c.latin,
    modern: c.modern,
    tier: c.tier,
    lon: +pos[0].toFixed(DIGITS),
    lat: +pos[1].toFixed(DIGITS),
    node: hit.v,
    snapKm: +hit.km.toFixed(2),
    pleiades: best ? best.id : null,
    giant: uf.find(hit.v) === giantRoot,
  });
}
log(`cities: ${cities.length} placed`);

// ---------------------------------------------------------------- Harvard 2008
const lccEd50 =
  "+proj=lcc +lat_1=43 +lat_2=62 +lat_0=30 +lon_0=10 +x_0=0 +y_0=0 +ellps=intl +towgs84=-87,-98,-121,0,0,0,0 +units=m +no_defs";
const fromLcc = proj4(lccEd50, "WGS84");
// SOURCE = scale of the map the line was digitised from (150K, 500K, 1M) or TIB (Tabula Imperii Byzantini)
const hvLines: { line: LonLat[]; major: boolean; certain: boolean; source: string }[] = [];
{
  const src = await shapefile.open(resolve(DATA, "harvard/roman_roads_v2008.shp"), resolve(DATA, "harvard/roman_roads_v2008.dbf"));
  for (;;) {
    const r = await src.read();
    if (r.done) break;
    const g = r.value.geometry as { type: string; coordinates: number[][] | number[][][] };
    const parts = (g.type === "LineString" ? [g.coordinates] : g.coordinates) as number[][][];
    const pr = r.value.properties as Record<string, string | null>;
    for (const part of parts)
      hvLines.push({
        line: part.map((c) => fromLcc.forward([c[0], c[1]]) as LonLat),
        major: pr.CLASS === "Major Road",
        certain: (pr.CERTAINTY ?? "").toUpperCase() === "YES",
        source: (pr.SOURCE as string | null) ?? "",
      });
  }
}
const hvKm = hvLines.reduce((s, x) => s + polylineKm(x.line), 0);
log(`Harvard: ${hvLines.length} lines, ${hvKm.toFixed(0)} km`);

// 2025 vs 2008 matching. Each 2025 segment is sampled every 1 km; a sample is "matched" when a
// 2008 line passes within 3 km, "shifted" when the nearest 2008 line within 8 km runs in the same
// direction (within 25 degrees), else unmatched. The segment takes the majority class:
// 0 same road, 1 same road but shifted 3 to 8 km (the 2008 data was traced from 1:500k to 1:1M maps),
// 2 new in 2025.
const MATCH_KM = 3,
  SHIFT_KM = 8,
  MAX_ANGLE = 25;
const hvCell = 0.08; // degrees, about 9 km: a 3 x 3 block covers SHIFT_KM
const hvPts = new Map<string, { p: LonLat; dir: number }[]>();
const cellKey = (x: number, y: number): string => `${Math.floor(x / hvCell)},${Math.floor(y / hvCell)}`;
const dirOf = (a: LonLat, b: LonLat): number => {
  const k = Math.cos((a[1] * Math.PI) / 180);
  return ((Math.atan2(b[1] - a[1], (b[0] - a[0]) * k) * 180) / Math.PI + 180) % 180; // undirected, 0..180
};
const angleDiff = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 180;
  return Math.min(d, 180 - d);
};
for (const hl of hvLines) {
  const n = Math.max(2, Math.ceil(polylineKm(hl.line) / 0.5) + 1);
  const pts = resample(hl.line, n);
  pts.forEach((p, k) => {
    const dir = dirOf(pts[Math.max(0, k - 1)], pts[Math.min(pts.length - 1, k + 1)]);
    const key = cellKey(p[0], p[1]);
    if (!hvPts.has(key)) hvPts.set(key, []);
    hvPts.get(key)!.push({ p, dir });
  });
}
function classify(p: LonLat, dir: number): 0 | 1 | 2 {
  const cx = Math.floor(p[0] / hvCell),
    cy = Math.floor(p[1] / hvCell);
  let shifted = false;
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++)
      for (const q of hvPts.get(`${cx + dx},${cy + dy}`) ?? []) {
        const km = haversineKm(p, q.p);
        if (km <= MATCH_KM) return 0;
        if (km <= SHIFT_KM && angleDiff(dir, q.dir) <= MAX_ANGLE) shifted = true;
      }
  return shifted ? 1 : 2;
}
const matchClass = segs.map((s) => {
  const n = Math.max(2, Math.ceil(s.km) + 1);
  const pts = resample(s.line, n);
  const counts = [0, 0, 0];
  pts.forEach((p, k) => counts[classify(p, dirOf(pts[Math.max(0, k - 1)], pts[Math.min(pts.length - 1, k + 1)]))]++);
  if (counts[2] > counts[0] + counts[1]) return 2;
  return counts[1] > counts[0] ? 1 : 0;
});
const kmByClass = [0, 0, 0];
segs.forEach((s, i) => (kmByClass[matchClass[i]] += s.km));
const newKm = kmByClass[2];
log(
  `2025 vs 2008: same road ${kmByClass[0].toFixed(0)} km, shifted 3-8 km ${kmByClass[1].toFixed(0)} km, new ${kmByClass[2].toFixed(0)} km`,
);

// ---------------------------------------------------------------- network metrics
// contract degree-2 chains (cities are kept as nodes) for betweenness
const keep = new Uint8Array(G.n);
for (let v = 0; v < G.n; v++) if (G.degree(v) !== 2) keep[v] = 1;
for (const c of cities) keep[c.node] = 1;
// a pure cycle of degree-2 nodes would never be visited: keep one node of any such loop
const cIdx = new Int32Array(G.n).fill(-1);
const cNodes: number[] = [];
const ca: number[] = [],
  cb: number[] = [],
  cw: number[] = [];
const cSegs: number[][] = [];
const visitedEdge = new Uint8Array(G.m);
function cid(v: number): number {
  if (cIdx[v] === -1) {
    cIdx[v] = cNodes.length;
    cNodes.push(v);
  }
  return cIdx[v];
}
function walk(start: number, k0: number): void {
  let w = 0;
  const chain: number[] = [];
  let u = start,
    k = k0;
  for (;;) {
    const e = G.eid[k];
    if (visitedEdge[e]) return;
    visitedEdge[e] = 1;
    chain.push(e);
    w += G.wt[k];
    const v = G.nbr[k];
    if (keep[v] || v === start) {
      ca.push(cid(start));
      cb.push(cid(v));
      cw.push(w);
      cSegs.push(chain);
      return;
    }
    // continue through degree-2 node v along its other edge
    const o = G.offsets[v];
    k = G.eid[o] === e ? o + 1 : o;
    u = v;
    void u;
  }
}
for (let v = 0; v < G.n; v++) if (keep[v]) for (let k = G.offsets[v]; k < G.offsets[v + 1]; k++) walk(v, k);
for (let e = 0; e < G.m; e++)
  if (!visitedEdge[e]) {
    keep[ea[e]] = 1;
    const v = ea[e];
    for (let k = G.offsets[v]; k < G.offsets[v + 1]; k++) walk(v, k);
  }
const CG = new Graph({ nodeCount: cNodes.length, a: ca, b: cb, w: cw });
log(`contracted graph: ${CG.n} nodes, ${CG.m} edges`);

// restrict betweenness to the giant component
const giantC = cNodes
  .map((v, i) => [v, i] as const)
  .filter(([v]) => uf.find(v) === giantRoot)
  .map(([, i]) => i);
log(`betweenness: ${giantC.length} sources (exact, giant component)`);
const bc = brandes(CG, giantC, (d, t) => process.stdout.write(`\r  ${d}/${t}`));
process.stdout.write("\n");
const segBetw = new Float64Array(G.m);
cSegs.forEach((chain, ce) => chain.forEach((e) => (segBetw[e] = bc.edge[ce])));
const nodeBetw = new Float64Array(G.n);
cNodes.forEach((v, i) => (nodeBetw[v] = bc.node[i]));
log("betweenness done");

// Same betweenness with the cost used by Pazout et al. (2026): walking time from Tobler's hiking
// function v = 6 exp(-3.5 |s + 0.05|) km/h, s = gradient from the segment's average slope.
const toblerHours = segs.map((s) => s.km / (6 * Math.exp(-3.5 * Math.abs(Math.tan((s.slope * Math.PI) / 180) + 0.05))));
const cwT = cSegs.map((chain) => chain.reduce((acc, e) => acc + toblerHours[e], 0));
const CGT = new Graph({ nodeCount: cNodes.length, a: ca, b: cb, w: cwT });
log("betweenness (Tobler travel time)");
const bcT = brandes(CGT, giantC, (d, t) => process.stdout.write(`\r  ${d}/${t}`));
process.stdout.write("\n");
const segBetwT = new Float64Array(G.m);
cSegs.forEach((chain, ce) => chain.forEach((e) => (segBetwT[e] = bcT.edge[ce])));
const nodeBetwT = new Float64Array(G.n);
cNodes.forEach((v, i) => (nodeBetwT[v] = bcT.node[i]));
const nodeBetwTSorted = [...giantC.map((i) => bcT.node[i])].sort((x, y) => y - x);
// rank agreement between the two cost models (Spearman on segment betweenness)
const rankArr = (a: Float64Array): Float64Array => {
  const idx = Array.from(a, (_, i) => i).sort((x, y) => a[x] - a[y]);
  const r = new Float64Array(a.length);
  idx.forEach((i, k) => (r[i] = k));
  return r;
};
const rA = rankArr(segBetw),
  rB = rankArr(segBetwT);
let d2 = 0;
for (let i = 0; i < G.m; i++) d2 += (rA[i] - rB[i]) ** 2;
const spearman = 1 - (6 * d2) / (G.m * (G.m ** 2 - 1));
log(`Spearman rank correlation, passability vs Tobler edge betweenness: ${spearman.toFixed(3)}`);

// closeness on the full graph for each city (mean effective km to all giant-component nodes)
const giantNodes: number[] = [];
for (let v = 0; v < G.n; v++) if (uf.find(v) === giantRoot) giantNodes.push(v);
const nodeBetwSorted = [...giantC.map((i) => bc.node[i])].sort((x, y) => y - x);
const cityStats = cities
  .filter((c) => uf.find(c.node) === giantRoot)
  .map((c) => {
    const sp = dijkstra(G, [c.node]);
    let sum = 0,
      harm = 0,
      cnt = 0;
    for (const v of giantNodes) {
      const d = sp.dist[v];
      if (!Number.isFinite(d) || v === c.node) continue;
      sum += d;
      harm += 1 / Math.max(d, 1);
      cnt++;
    }
    const b = nodeBetw[c.node];
    const bt = nodeBetwT[c.node];
    return {
      id: c.id,
      betweenness: b,
      betweennessRank: nodeBetwSorted.findIndex((x) => x <= b) + 1,
      betweennessTobler: Math.round(bt),
      betweennessToblerRank: nodeBetwTSorted.findIndex((x) => x <= bt) + 1,
      meanKm: sum / cnt,
      harmonic: harm,
    };
  });
cityStats.sort((x, y) => y.betweenness - x.betweenness);
log(
  "top cities by Tobler betweenness:",
  [...cityStats]
    .sort((x, y) => y.betweennessTobler - x.betweennessTobler)
    .slice(0, 8)
    .map((c) => `${c.id}#${c.betweennessToblerRank}`)
    .join(" "),
  "| roma #" + cityStats.find((c) => c.id === "roma")?.betweennessToblerRank,
  "constantinopolis #" + cityStats.find((c) => c.id === "constantinopolis")?.betweennessToblerRank,
);
log(
  "top cities by betweenness:",
  cityStats
    .slice(0, 8)
    .map((c) => `${c.id}#${c.betweennessRank}`)
    .join(" "),
);
const byClose = [...cityStats].sort((x, y) => x.meanKm - y.meanKm);
log(
  "top cities by closeness:",
  byClose
    .slice(0, 8)
    .map((c) => `${c.id}:${c.meanKm.toFixed(0)}km`)
    .join(" "),
);

// degree distribution (full graph and contracted junction graph)
const degHist = (g: Graph): number[] => {
  const h: number[] = [];
  for (let v = 0; v < g.n; v++) h[g.degree(v)] = (h[g.degree(v)] ?? 0) + 1;
  return Array.from(h, (x) => x ?? 0);
};

// bridges, iterative Tarjan on the full graph
function bridges(g: Graph): Uint8Array {
  const isBridge = new Uint8Array(g.m);
  const tin = new Int32Array(g.n).fill(-1);
  const low = new Int32Array(g.n);
  let timer = 0;
  const stackV: number[] = [],
    stackK: number[] = [],
    stackE: number[] = [];
  for (let s = 0; s < g.n; s++) {
    if (tin[s] !== -1) continue;
    tin[s] = low[s] = timer++;
    stackV.push(s);
    stackK.push(g.offsets[s]);
    stackE.push(-1);
    while (stackV.length) {
      const top = stackV.length - 1;
      const v = stackV[top];
      const k = stackK[top];
      if (k < g.offsets[v + 1]) {
        stackK[top] = k + 1;
        const e = g.eid[k];
        if (e === stackE[top]) continue;
        const to = g.nbr[k];
        if (tin[to] !== -1) low[v] = Math.min(low[v], tin[to]);
        else {
          tin[to] = low[to] = timer++;
          stackV.push(to);
          stackK.push(g.offsets[to]);
          stackE.push(e);
        }
      } else {
        stackV.pop();
        stackK.pop();
        const pe = stackE.pop()!;
        if (stackV.length) {
          const p = stackV[stackV.length - 1];
          low[p] = Math.min(low[p], low[v]);
          if (low[v] > tin[p]) isBridge[pe] = 1;
        }
      }
    }
  }
  return isBridge;
}
const isBridge = bridges(G);
const bridgeKm = segs.reduce((acc, s, i) => acc + (isBridge[i] ? s.km : 0), 0);
log(`bridges: ${isBridge.reduce((a, b) => a + b, 0)} segments, ${bridgeKm.toFixed(0)} km`);

// percolation: remove segments in an order, track largest component (fraction of nodes)
function percolation(order: number[]): number[] {
  // add edges back in reverse order; record largest component after each count of removed edges
  const u = new UnionFind(G.n);
  let largest = 1;
  const curve = new Float64Array(G.m + 1);
  curve[G.m] = 1 / G.n;
  for (let i = G.m - 1; i >= 0; i--) {
    const e = order[i];
    if (u.union(ea[e], eb[e])) largest = Math.max(largest, u.size[u.find(ea[e])]);
    curve[i] = largest / G.n;
  }
  const out: number[] = [];
  for (let p = 0; p <= 100; p++) out.push(+curve[Math.round((p / 100) * G.m)].toFixed(4));
  return out;
}
const rand = rng(42);
const randomOrder = Array.from({ length: G.m }, (_, i) => i);
for (let i = randomOrder.length - 1; i > 0; i--) {
  const j = Math.floor(rand() * (i + 1));
  [randomOrder[i], randomOrder[j]] = [randomOrder[j], randomOrder[i]];
}
const targetedOrder = Array.from({ length: G.m }, (_, i) => i).sort((x, y) => segBetw[y] - segBetw[x]);
const rankOf = (order: number[]): Int32Array => {
  const r = new Int32Array(order.length);
  order.forEach((e, i) => (r[e] = i));
  return r;
};
const randomRank = rankOf(randomOrder),
  targetedRank = rankOf(targetedOrder);
const percRandom = percolation(randomOrder),
  percTargeted = percolation(targetedOrder);
log(`percolation: largest component after 10% removed, random ${percRandom[10]}, targeted ${percTargeted[10]}`);

// ---------------------------------------------------------------- metro layout
const metro = buildMetro({ G, nodes, segs, cities, log });

// ---------------------------------------------------------------- outputs
const maxB = Math.max(...segBetw);
const maxBT = Math.max(...segBetwT);
const roadFeatures = segs.map((s, i) => ({
  type: "Feature",
  id: i,
  properties: {
    i,
    m: s.main ? 1 : 0,
    c: s.cert,
    n: s.name || undefined,
    tp: /Peutinger/.test(s.itin) ? 1 : 0,
    ia: /Antonin/.test(s.itin) ? 1 : 0,
    nw: matchClass[i],
    br: isBridge[i] ? 1 : 0,
    b: +Math.sqrt(segBetw[i] / maxB).toFixed(3),
    bt: +Math.sqrt(segBetwT[i] / maxBT).toFixed(3),
    rr: +(randomRank[i] / G.m).toFixed(4),
    rt: +(targetedRank[i] / G.m).toFixed(4),
    y0: s.y0 ?? periodStartYear(s.period) ?? undefined,
    ys: s.y0src >= 0 ? s.y0src : undefined,
    y1: s.y1 ?? undefined,
    per: s.period ?? undefined,
    km: +s.km.toFixed(2),
  },
  geometry: { type: "LineString", coordinates: round(s.line, DIGITS) },
}));
write("itinere.json", { type: "FeatureCollection", features: roadFeatures });

write("harvard.json", {
  type: "FeatureCollection",
  features: hvLines.map((h) => ({
    type: "Feature",
    properties: { m: h.major ? 1 : 0, s: h.source || undefined, c: h.certain ? 1 : 0 },
    geometry: { type: "LineString", coordinates: round(h.line, DIGITS) },
  })),
});

write("graph.json", {
  nodes: nodes.map((p) => [+p[0].toFixed(DIGITS), +p[1].toFixed(DIGITS)]),
  a: ea,
  b: eb,
  km: segs.map((s) => +s.km.toFixed(3)),
  pass: segs.map((s) => +s.pass.toFixed(3)),
});

write("cities.json", cities);

const land = JSON.parse(readFileSync(resolve(DATA, "naturalearth/ne_50m_land.geojson"), "utf8")) as {
  features: { geometry: { type: string; coordinates: number[][][] | number[][][][] } }[];
};
const clipBox = (r: number[][]): boolean => r.some(([x, y]) => x > -20 && x < 60 && y > 15 && y < 65);
write("land.json", {
  type: "FeatureCollection",
  features: land.features.flatMap((f) => {
    const polys = (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates) as number[][][][];
    return polys
      .filter((poly) => clipBox(poly[0]))
      .map((poly) => ({
        type: "Feature",
        properties: {},
        geometry: { type: "Polygon", coordinates: poly.map((ring) => round(ring as LonLat[], DIGITS)) },
      }));
  }),
});

const romeStats = cityStats.find((c) => c.id === "roma");
const constStats = cityStats.find((c) => c.id === "constantinopolis");
write("metrics.json", {
  generated: new Date().toISOString().slice(0, 10),
  sources: {
    itinere: "Itiner-e static 2024, de Soto et al. 2025, doi:10.5281/zenodo.17122148, CC BY 4.0",
    harvard: "DARMC Roman Road Network (version 2008), McCormick et al., doi:10.7910/DVN/TI0KAU, CC BY-NC 3.0",
    pleiades: "Pleiades places dump, CC BY 3.0",
  },
  totals: {
    itinereSegments: itRaw.features.length,
    itinereKm: Math.round(itKm),
    harvardLines: hvLines.length,
    harvardKm: Math.round(hvKm),
    newKm: Math.round(newKm),
    sameKm: Math.round(kmByClass[0]),
    shiftedKm: Math.round(kmByClass[1]),
    mainKm: Math.round(segs.reduce((a, s) => a + (s.main ? s.km : 0), 0)),
    certainKm: Math.round(segs.reduce((a, s) => a + (s.cert === 0 ? s.km : 0), 0)),
    hypotheticalKm: Math.round(segs.reduce((a, s) => a + (s.cert === 2 ? s.km : 0), 0)),
    peutingerKm: Math.round(segs.reduce((a, s) => a + (/Peutinger/.test(s.itin) ? s.km : 0), 0)),
    datedSegments: segs.filter((s) => s.y0 !== null).length,
    periodDatedSegments: segs.filter((s) => s.y0src === 1).length,
    endDatedSegments: segs.filter((s) => s.y1 !== null).length,
  },
  graph: {
    nodes: G.n,
    edges: G.m,
    components: comps.length,
    largestComponentShare: +(comps[0] / G.n).toFixed(4),
    contractedNodes: CG.n,
    contractedEdges: CG.m,
    rankedJunctions: giantC.length,
    degreeHistogram: degHist(G),
    junctionDegreeHistogram: degHist(CG),
    bridges: isBridge.reduce((a, b) => a + b, 0),
    bridgeKm: Math.round(bridgeKm),
  },
  cities: cityStats.map((c) => ({
    ...c,
    betweenness: Math.round(c.betweenness),
    meanKm: Math.round(c.meanKm),
    harmonic: +c.harmonic.toFixed(3),
  })),
  toblerVsPassabilitySpearman: +spearman.toFixed(3),
  romeVsConstantinople: { roma: romeStats, constantinopolis: constStats },
  percolation: { random: percRandom, targeted: percTargeted },
});
write("metro.json", metro);

// sanity: a known route
{
  const ci = (id: string): number => cities.find((c) => c.id === id)!.node;
  const sp = dijkstra(G, [ci("lutetia")]);
  const p = pathTo(sp, ci("roma"));
  const km = p.edges.reduce((a, e) => a + segs[e].km, 0);
  log(`check: Lutetia to Roma ${km.toFixed(0)} km over ${p.edges.length} segments (effective ${sp.dist[ci("roma")].toFixed(0)})`);
}
log("done");
