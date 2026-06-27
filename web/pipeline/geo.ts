/** Small geometry helpers: distances, simplification, rounding. */

export type LonLat = [number, number];

const R_KM = 6371.0088;
const RAD = Math.PI / 180;

/** Great-circle distance in km. */
export function haversineKm(a: LonLat, b: LonLat): number {
  const dLat = (b[1] - a[1]) * RAD;
  const dLon = (b[0] - a[0]) * RAD;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function polylineKm(line: LonLat[]): number {
  let km = 0;
  for (let i = 1; i < line.length; i++) km += haversineKm(line[i - 1], line[i]);
  return km;
}

function perpDist(p: LonLat, a: LonLat, b: LonLat): number {
  // Planar distance in degrees, longitude scaled by cos(lat): good enough for simplification.
  const k = Math.cos(a[1] * RAD);
  const ax = a[0] * k,
    ay = a[1],
    bx = b[0] * k,
    by = b[1],
    px = p[0] * k,
    py = p[1];
  const dx = bx - ax,
    dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Douglas-Peucker, iterative. Tolerance in degrees of latitude. */
export function simplify(line: LonLat[], tol: number): LonLat[] {
  if (line.length <= 2) return line.slice();
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack: [number, number][] = [[0, line.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    let maxD = 0,
      idx = -1;
    for (let k = i + 1; k < j; k++) {
      const d = perpDist(line[k], line[i], line[j]);
      if (d > maxD) {
        maxD = d;
        idx = k;
      }
    }
    if (maxD > tol && idx > 0) {
      keep[idx] = 1;
      stack.push([i, idx], [idx, j]);
    }
  }
  return line.filter((_, i) => keep[i] === 1);
}

export function round(line: LonLat[], digits = 4): LonLat[] {
  const f = 10 ** digits;
  return line.map(([x, y]) => [Math.round(x * f) / f, Math.round(y * f) / f]);
}

/** Resample a polyline to n points evenly spaced along its length. */
export function resample(line: LonLat[], n: number): LonLat[] {
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const total = cum[cum.length - 1];
  const out: LonLat[] = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const t = (total * k) / (n - 1);
    while (j < line.length - 2 && cum[j + 1] < t) j++;
    const seg = cum[j + 1] - cum[j] || 1;
    const u = Math.min(1, Math.max(0, (t - cum[j]) / seg));
    out.push([line[j][0] + u * (line[j + 1][0] - line[j][0]), line[j][1] + u * (line[j + 1][1] - line[j][1])]);
  }
  return out;
}

/** Uniform grid spatial index over points, cell size in degrees. */
export class PointGrid<T> {
  private cells = new Map<string, { p: LonLat; v: T }[]>();
  constructor(private cell: number) {}
  private key(x: number, y: number): string {
    return `${Math.floor(x / this.cell)},${Math.floor(y / this.cell)}`;
  }
  add(p: LonLat, v: T): void {
    const k = this.key(p[0], p[1]);
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = []));
    c.push({ p, v });
  }
  /** Nearest item within maxKm, searching the 3x3 block of cells around p. */
  nearest(p: LonLat, maxKm: number): { v: T; km: number } | null {
    const cx = Math.floor(p[0] / this.cell),
      cy = Math.floor(p[1] / this.cell);
    let best: { v: T; km: number } | null = null;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const c = this.cells.get(`${cx + dx},${cy + dy}`);
        if (!c) continue;
        for (const it of c) {
          const km = haversineKm(p, it.p);
          if (km <= maxKm && (!best || km < best.km)) best = { v: it.v, km };
        }
      }
    return best;
  }
}
