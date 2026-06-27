// Copies phase 1 outputs into public/ for the gallery page:
// - small JPEG previews (examples/phase1/previews) to public/gallery
// - Folium maps under 1 MB to public/legacy. The two full-network maps (5 MB each) and the
//   Kepler.gl export (11 MB, embeds a Google Analytics snippet) stay local and out of git.
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const phase1 = resolve(here, "../../examples/phase1");
const jobs = [
  { src: resolve(phase1, "previews"), out: resolve(here, "../public/gallery"), keep: (f) => f.endsWith(".jpg") },
  {
    src: resolve(phase1, "interactive"),
    out: resolve(here, "../public/legacy"),
    keep: (f, p) => f.endsWith(".html") && statSync(p).size < 1e6,
  },
];
for (const { src, out, keep } of jobs) {
  if (!existsSync(src)) continue;
  mkdirSync(out, { recursive: true });
  for (const f of readdirSync(src)) {
    const p = resolve(src, f);
    if (!keep(f, p)) continue;
    copyFileSync(p, resolve(out, f));
    console.log("copied", f);
  }
}
