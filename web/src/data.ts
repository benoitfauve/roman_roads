import { Graph } from "./lib/graph";

export interface RoadProps {
  i: number;
  m: 0 | 1;
  c: 0 | 1 | 2;
  n?: string;
  tp: 0 | 1;
  ia: 0 | 1;
  nw: 0 | 1 | 2;
  br: 0 | 1;
  b: number;
  bt: number;
  rr: number;
  rt: number;
  y0?: number;
  ys?: 0 | 1;
  y1?: number;
  per?: string;
  km: number;
}
export interface RoadFeature {
  type: "Feature";
  id: number;
  properties: RoadProps;
  geometry: { type: "LineString"; coordinates: [number, number][] };
}
export interface FC<F> {
  type: "FeatureCollection";
  features: F[];
}
export interface City {
  id: string;
  latin: string;
  modern: string;
  tier: 1 | 2;
  lon: number;
  lat: number;
  node: number;
  giant: boolean;
  pleiades: string | null;
}
export interface Metrics {
  generated: string;
  sources: Record<string, string>;
  totals: Record<string, number>;
  graph: {
    nodes: number;
    edges: number;
    components: number;
    largestComponentShare: number;
    rankedJunctions: number;
    degreeHistogram: number[];
    junctionDegreeHistogram: number[];
    bridges: number;
    bridgeKm: number;
  };
  cities: {
    id: string;
    betweenness: number;
    betweennessRank: number;
    betweennessTobler: number;
    betweennessToblerRank: number;
    meanKm: number;
    harmonic: number;
  }[];
  toblerVsPassabilitySpearman?: number;
  percolation: { random: number[]; targeted: number[] };
}
export interface Metro {
  stations: { id: string; latin: string; modern: string; tier: 1 | 2; geo: [number, number]; sch: [number, number] }[];
  links: { a: number; b: number; km: number; line: number; geo: [number, number][]; sch: [number, number][]; oct: [number, number][] }[];
  lines: { id: number; name: string; color: string; stations: number[] }[];
}
export interface RawGraph {
  nodes: [number, number][];
  a: number[];
  b: number[];
  km: number[];
  pass: number[];
}

export interface Data {
  roads: FC<RoadFeature>;
  harvard: FC<unknown>;
  land: FC<unknown>;
  cities: City[];
  metrics: Metrics;
  metro: Metro;
  raw: RawGraph;
  /** weight = effective km (km / passability) */
  graph: Graph;
  cityById: Map<string, City>;
}

const base = import.meta.env.BASE_URL;
async function get<T>(name: string): Promise<T> {
  const r = await fetch(`${base}data/${name}`);
  if (!r.ok) throw new Error(`failed to load ${name}: ${r.status}`);
  return (await r.json()) as T;
}

export async function loadCore(onProgress: (msg: string) => void): Promise<Data> {
  onProgress("roads");
  const [roads, land, cities, metrics, raw] = await Promise.all([
    get<FC<RoadFeature>>("itinere.json"),
    get<FC<unknown>>("land.json"),
    get<City[]>("cities.json"),
    get<Metrics>("metrics.json"),
    get<RawGraph>("graph.json"),
  ]);
  onProgress("network");
  const graph = new Graph({
    nodeCount: raw.nodes.length,
    a: raw.a,
    b: raw.b,
    w: raw.km.map((k, i) => k / raw.pass[i]),
  });
  return {
    roads,
    land,
    cities,
    metrics,
    raw,
    graph,
    harvard: { type: "FeatureCollection", features: [] },
    metro: { stations: [], links: [], lines: [] },
    cityById: new Map(cities.map((c) => [c.id, c])),
  };
}

let harvardP: Promise<FC<unknown>> | null = null;
export function loadHarvard(): Promise<FC<unknown>> {
  return (harvardP ??= get<FC<unknown>>("harvard.json"));
}
let metroP: Promise<Metro> | null = null;
export function loadMetro(): Promise<Metro> {
  return (metroP ??= get<Metro>("metro.json"));
}

/** Nearest graph node to a lon/lat (linear scan, 10k nodes is fast enough on click). */
export function nearestNode(raw: RawGraph, lon: number, lat: number): number {
  const k = Math.cos((lat * Math.PI) / 180);
  let best = 0,
    bd = Infinity;
  for (let i = 0; i < raw.nodes.length; i++) {
    const dx = (raw.nodes[i][0] - lon) * k,
      dy = raw.nodes[i][1] - lat;
    const d = dx * dx + dy * dy;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}
