/**
 * Graph algorithms shared by the data pipeline (Node) and the app (browser).
 * Undirected weighted graph stored as compressed adjacency arrays (CSR).
 */

export interface EdgeList {
  nodeCount: number;
  a: Int32Array | number[];
  b: Int32Array | number[];
  w: Float64Array | number[];
}

export class Graph {
  readonly n: number;
  readonly m: number;
  /** offsets[v]..offsets[v+1] index into nbr / wt / eid */
  readonly offsets: Int32Array;
  readonly nbr: Int32Array;
  readonly wt: Float64Array;
  readonly eid: Int32Array;

  constructor(e: EdgeList) {
    this.n = e.nodeCount;
    this.m = e.a.length;
    const deg = new Int32Array(this.n + 1);
    for (let i = 0; i < this.m; i++) {
      deg[e.a[i]]++;
      deg[e.b[i]]++;
    }
    this.offsets = new Int32Array(this.n + 1);
    for (let v = 0; v < this.n; v++) this.offsets[v + 1] = this.offsets[v] + deg[v];
    const fill = this.offsets.slice(0, this.n);
    this.nbr = new Int32Array(2 * this.m);
    this.wt = new Float64Array(2 * this.m);
    this.eid = new Int32Array(2 * this.m);
    for (let i = 0; i < this.m; i++) {
      const a = e.a[i],
        b = e.b[i],
        w = e.w[i];
      let k = fill[a]++;
      this.nbr[k] = b;
      this.wt[k] = w;
      this.eid[k] = i;
      k = fill[b]++;
      this.nbr[k] = a;
      this.wt[k] = w;
      this.eid[k] = i;
    }
  }

  degree(v: number): number {
    return this.offsets[v + 1] - this.offsets[v];
  }
}

/** Binary min-heap of (key, value) with typed arrays; lazy deletion. */
class MinHeap {
  private keys: Float64Array;
  private vals: Int32Array;
  size = 0;
  constructor(cap: number) {
    this.keys = new Float64Array(cap);
    this.vals = new Int32Array(cap);
  }
  push(k: number, v: number): void {
    if (this.size === this.keys.length) {
      const nk = new Float64Array(this.size * 2);
      nk.set(this.keys);
      const nv = new Int32Array(this.size * 2);
      nv.set(this.vals);
      this.keys = nk;
      this.vals = nv;
    }
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= k) break;
      this.keys[i] = this.keys[p];
      this.vals[i] = this.vals[p];
      i = p;
    }
    this.keys[i] = k;
    this.vals[i] = v;
  }
  /** Pops the minimum; returns its value, key in this.lastKey. */
  lastKey = 0;
  pop(): number {
    const topV = this.vals[0];
    this.lastKey = this.keys[0];
    const k = this.keys[--this.size];
    const v = this.vals[this.size];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.size) break;
      if (c + 1 < this.size && this.keys[c + 1] < this.keys[c]) c++;
      if (this.keys[c] >= k) break;
      this.keys[i] = this.keys[c];
      this.vals[i] = this.vals[c];
      i = c;
    }
    this.keys[i] = k;
    this.vals[i] = v;
    return topV;
  }
}

export interface ShortestPaths {
  dist: Float64Array;
  /** predecessor node, -1 for source / unreachable */
  prev: Int32Array;
  /** edge used to reach the node, -1 for source / unreachable */
  prevEdge: Int32Array;
}

/**
 * Dijkstra from one or more sources. `edgeWeight` can override weights (for example to
 * remove edges with Infinity).
 */
export function dijkstra(g: Graph, sources: number[], edgeWeight?: (edge: number, w: number) => number, maxDist = Infinity): ShortestPaths {
  const dist = new Float64Array(g.n).fill(Infinity);
  const prev = new Int32Array(g.n).fill(-1);
  const prevEdge = new Int32Array(g.n).fill(-1);
  const heap = new MinHeap(1024);
  for (const s of sources) {
    dist[s] = 0;
    heap.push(0, s);
  }
  while (heap.size) {
    const u = heap.pop();
    const d = heap.lastKey;
    if (d > dist[u]) continue;
    if (d > maxDist) break;
    for (let k = g.offsets[u]; k < g.offsets[u + 1]; k++) {
      const w = edgeWeight ? edgeWeight(g.eid[k], g.wt[k]) : g.wt[k];
      if (!Number.isFinite(w)) continue;
      const v = g.nbr[k];
      const nd = d + w;
      if (nd < dist[v]) {
        dist[v] = nd;
        prev[v] = u;
        prevEdge[v] = g.eid[k];
        heap.push(nd, v);
      }
    }
  }
  return { dist, prev, prevEdge };
}

/** Node path from source to target using a ShortestPaths result. */
export function pathTo(sp: ShortestPaths, target: number): { nodes: number[]; edges: number[] } {
  const nodes: number[] = [];
  const edges: number[] = [];
  if (!Number.isFinite(sp.dist[target])) return { nodes, edges };
  for (let v = target; v !== -1; v = sp.prev[v]) {
    nodes.push(v);
    if (sp.prevEdge[v] !== -1) edges.push(sp.prevEdge[v]);
  }
  return { nodes: nodes.reverse(), edges: edges.reverse() };
}

/** Disjoint-set union with path halving and union by size. */
export class UnionFind {
  parent: Int32Array;
  size: Int32Array;
  components: number;
  constructor(n: number) {
    this.parent = new Int32Array(n);
    this.size = new Int32Array(n).fill(1);
    for (let i = 0; i < n; i++) this.parent[i] = i;
    this.components = n;
  }
  find(x: number): number {
    while (this.parent[x] !== x) {
      this.parent[x] = this.parent[this.parent[x]];
      x = this.parent[x];
    }
    return x;
  }
  union(a: number, b: number): boolean {
    let ra = this.find(a),
      rb = this.find(b);
    if (ra === rb) return false;
    if (this.size[ra] < this.size[rb]) [ra, rb] = [rb, ra];
    this.parent[rb] = ra;
    this.size[ra] += this.size[rb];
    this.components--;
    return true;
  }
}

/**
 * Brandes betweenness centrality for a weighted undirected graph, node and edge scores.
 * `sources` restricts the outer loop (sampling); scores are then rescaled by n / |sources|.
 * Shortest paths with equal length (within 1e-9) are counted as ties.
 */
export function brandes(
  g: Graph,
  sources?: number[],
  onProgress?: (done: number, total: number) => void,
): { node: Float64Array; edge: Float64Array } {
  const n = g.n;
  const node = new Float64Array(n);
  const edge = new Float64Array(g.m);
  const dist = new Float64Array(n);
  const sigma = new Float64Array(n);
  const delta = new Float64Array(n);
  const order = new Int32Array(n);
  // predecessor lists stored as (node, edge) pairs in a flat array per target
  const predStart = new Int32Array(n);
  const predCount = new Int32Array(n);
  const predNode = new Int32Array(2 * g.m);
  const predEdge = new Int32Array(2 * g.m);
  for (let v = 0; v < n; v++) predStart[v] = g.offsets[v];
  const src = sources ?? Array.from({ length: n }, (_, i) => i);
  const heap = new MinHeap(1024);
  const EPS = 1e-9;
  src.forEach((s, si) => {
    dist.fill(Infinity);
    sigma.fill(0);
    delta.fill(0);
    predCount.fill(0);
    let cnt = 0;
    dist[s] = 0;
    sigma[s] = 1;
    heap.size = 0;
    heap.push(0, s);
    while (heap.size) {
      const u = heap.pop();
      const d = heap.lastKey;
      if (d > dist[u] + EPS) continue;
      if (d < dist[u] - EPS) continue;
      order[cnt++] = u;
      for (let k = g.offsets[u]; k < g.offsets[u + 1]; k++) {
        const v = g.nbr[k];
        const nd = d + g.wt[k];
        if (nd < dist[v] - EPS) {
          dist[v] = nd;
          sigma[v] = sigma[u];
          predCount[v] = 1;
          predNode[predStart[v]] = u;
          predEdge[predStart[v]] = g.eid[k];
          heap.push(nd, v);
        } else if (Math.abs(nd - dist[v]) <= EPS && v !== s) {
          sigma[v] += sigma[u];
          const j = predStart[v] + predCount[v]++;
          predNode[j] = u;
          predEdge[j] = g.eid[k];
        }
      }
    }
    // a node may be pushed to `order` twice when ties are popped; dedupe by sigma processing
    const seen = new Uint8Array(n);
    for (let i = cnt - 1; i >= 0; i--) {
      const w = order[i];
      if (seen[w]) continue;
      seen[w] = 1;
      for (let j = predStart[w]; j < predStart[w] + predCount[w]; j++) {
        const v = predNode[j];
        const c = (sigma[v] / sigma[w]) * (1 + delta[w]);
        delta[v] += c;
        edge[predEdge[j]] += c;
      }
      if (w !== s) node[w] += delta[w];
    }
    if (onProgress && si % 200 === 0) onProgress(si, src.length);
  });
  const scale = (sources ? n / src.length : 1) / 2; // undirected: each pair counted twice
  for (let v = 0; v < n; v++) node[v] *= scale;
  for (let e = 0; e < g.m; e++) edge[e] *= scale;
  return { node, edge };
}

/** Mulberry32 seeded PRNG, so the "random" removal order is reproducible. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
