import "maplibre-gl/dist/maplibre-gl.css";
import "./style.css";
import maplibregl from "maplibre-gl";
import { loadCore, type City } from "./data";
import { addGlow, createMap, onceLoaded } from "./map";
import type { Ctx, Mode } from "./types";
import { h } from "./ui";
import { cityTip } from "./cityTip";
import { createLayers, type Layers } from "./layers";
import { glowMode } from "./modes/glow";
import { compareMode } from "./modes/compare";
import { waveMode } from "./modes/wave";
import { warpMode } from "./modes/warp";
import { metroMode } from "./modes/metro";
import { xrayMode } from "./modes/xray";
import { breakMode } from "./modes/break";
import { peutingerMode } from "./modes/peutinger";
import { rideMode } from "./modes/ride";
import { modernMode } from "./modes/modern";
import { timelineMode } from "./modes/timeline";

const MODES: Mode[] = [
  glowMode,
  compareMode,
  waveMode,
  warpMode,
  metroMode,
  xrayMode,
  breakMode,
  peutingerMode,
  rideMode,
  modernMode,
  timelineMode,
];

const $ = <T extends HTMLElement>(sel: string): T => document.querySelector<T>(sel)!;

async function main(): Promise<void> {
  const loading = $("#loading");
  const data = await loadCore((msg) => (loading.querySelector("span")!.textContent = `Loading ${msg}...`));
  const map = createMap($("#map"), data);
  await onceLoaded(map);
  map.addSource("roads", { type: "geojson", data: data.roads as never, promoteId: "i" });
  const glow = addGlow(map, "roads", "r");
  // keep the empire clear of the side panel on wide screens
  const pad = (): void =>
    void map.setPadding(innerWidth > 720 ? { top: 60, right: 360, bottom: 0, left: 0 } : { top: 90, right: 0, bottom: 200, left: 0 });
  pad();
  window.addEventListener("resize", pad);
  loading.remove();

  // ---- hash state: #mode/origin/speed
  const parseHash = (): { mode: string; origin: string; speed: number } => {
    const [mode, origin, speed] = location.hash.replace(/^#/, "").split("/");
    return { mode: mode || "glow", origin: origin || "roma", speed: parseInt(speed, 10) || 30 };
  };
  const init = parseHash();
  let current: Mode | null = null;
  const tip = $("#tooltip");
  let layers: Layers | null = null;
  const ctx: Ctx = {
    data,
    map,
    glow,
    panel: $("#panel-body"),
    canvas: $<HTMLCanvasElement>("#canvas"),
    state: { origin: init.origin, speed: init.speed },
    setHash: () => history.replaceState(null, "", `#${current?.id ?? "glow"}/${ctx.state.origin}/${ctx.state.speed}`),
    toast: (msg) => {
      const t = $("#toast");
      t.textContent = msg;
      t.classList.add("on");
      setTimeout(() => t.classList.remove("on"), 2200);
    },
    get layers(): Layers {
      return layers!;
    },
    tooltip: (html, x = 0, y = 0) => {
      if (!html) return void tip.classList.remove("on");
      tip.innerHTML = html;
      tip.classList.add("on");
      tip.style.transform = `translate(${Math.min(x + 14, innerWidth - 240)}px, ${y + 14}px)`;
    },
  };

  layers = createLayers(map, glow, document.body, ctx.tooltip);

  // ---- city labels: Latin name on the map, modern name on hover
  for (const c of data.cities) {
    const el = h(
      "div",
      { class: `city-label tier${c.tier}`, tabindex: 0, "aria-label": `${c.latin}, today ${c.modern}` },
      h("span", { class: "city-dot" }),
      c.latin,
    );
    el.addEventListener("mouseenter", (e) => ctx.tooltip(cityTip(c), (e as MouseEvent).clientX, (e as MouseEvent).clientY));
    // stop the event here so the map's road tooltips underneath do not replace the city tooltip
    el.addEventListener("mousemove", (e) => {
      e.stopPropagation();
      ctx.tooltip(cityTip(c), (e as MouseEvent).clientX, (e as MouseEvent).clientY);
    });
    el.addEventListener("mouseleave", () => ctx.tooltip(null));
    el.addEventListener("focus", () => {
      const r = el.getBoundingClientRect();
      ctx.tooltip(cityTip(c), r.right, r.top);
    });
    el.addEventListener("blur", () => ctx.tooltip(null));
    new maplibregl.Marker({ element: el, anchor: "left", offset: [-4, 0] }).setLngLat([c.lon, c.lat]).addTo(map);
  }
  const zoomClass = (): void => void document.body.classList.toggle("zoomed-in", map.getZoom() >= 5.2);
  map.on("zoom", zoomClass);
  zoomClass();

  // ---- mode bar
  const bar = $("#modes");
  for (const m of MODES)
    bar.append(
      h(
        "button",
        { class: "mode", "data-mode": m.id, title: `${m.blurb} (key ${m.key})`, onclick: () => void setMode(m.id) },
        h("kbd", {}, m.key.toUpperCase()),
        m.label,
      ),
    );

  let switching = Promise.resolve();
  async function setMode(id: string): Promise<void> {
    await switching;
    const next = MODES.find((m) => m.id === id) ?? glowMode;
    if (next === current) return;
    let done!: () => void;
    switching = new Promise((r) => (done = r));
    try {
      current?.exit(ctx);
      ctx.panel.replaceChildren();
      ctx.tooltip(null);
      current = next;
      document.body.dataset.kind = next.kind;
      for (const b of bar.querySelectorAll<HTMLElement>(".mode")) b.classList.toggle("on", b.dataset.mode === next.id);
      $("#mode-title").textContent = next.label;
      $("#mode-blurb").textContent = next.blurb;
      ctx.setHash();
      await next.enter(ctx);
    } catch (err) {
      console.error(err);
      ctx.toast(`Mode failed: ${(err as Error).message}`);
    } finally {
      done();
    }
  }

  // ---- command palette (ctrl/cmd + K or /)
  const pal = $("#palette");
  const palInput = $<HTMLInputElement>("#palette input");
  const palList = $("#palette ul");
  let palItems: { label: string; sub: string; run: () => void }[] = [];
  let palSel = 0;
  const allItems = (): typeof palItems => [
    ...MODES.map((m) => ({ label: m.label, sub: `mode, key ${m.key}`, run: () => void setMode(m.id) })),
    ...data.cities.map((c: City) => ({
      label: c.latin,
      sub: c.modern,
      run: () => {
        if (current?.pickCity) current.pickCity(ctx, c);
        else if (current?.kind === "map") map.flyTo({ center: [c.lon, c.lat], zoom: 9, speed: 1.4 });
        else ctx.state.origin = c.id;
      },
    })),
  ];
  const renderPal = (): void => {
    const q = palInput.value.trim().toLowerCase();
    palItems = allItems()
      .filter((it) => !q || it.label.toLowerCase().includes(q) || it.sub.toLowerCase().includes(q))
      .slice(0, 12);
    palSel = Math.min(palSel, Math.max(0, palItems.length - 1));
    palList.replaceChildren(
      ...palItems.map((it, i) =>
        h(
          "li",
          { class: i === palSel ? "on" : "", onclick: () => ((palSel = i), runPal()) },
          h("span", {}, it.label),
          h("span", { class: "sub" }, it.sub),
        ),
      ),
    );
  };
  const openPal = (): void => {
    pal.hidden = false;
    palInput.value = "";
    palSel = 0;
    renderPal();
    palInput.focus();
  };
  const closePal = (): void => {
    pal.hidden = true;
  };
  const runPal = (): void => {
    const it = palItems[palSel];
    closePal();
    it?.run();
  };
  palInput.addEventListener("input", () => ((palSel = 0), renderPal()));
  palInput.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      palSel = e.key === "ArrowDown" ? Math.min(palItems.length - 1, palSel + 1) : Math.max(0, palSel - 1);
      renderPal();
    } else if (e.key === "Enter") runPal();
    else if (e.key === "Escape") closePal();
  });
  pal.addEventListener("click", (e) => e.target === pal && closePal());
  $("#search").addEventListener("click", openPal);

  // ---- keyboard
  window.addEventListener("keydown", (e) => {
    const typing = (e.target as HTMLElement).closest("input, select, textarea");
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      return pal.hidden ? openPal() : closePal();
    }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "/") {
      e.preventDefault();
      return openPal();
    }
    if (e.key === "?") return void $<HTMLDialogElement>("#about").showModal();
    if (e.key === "p") return void document.body.classList.toggle("panel-hidden");
    if (e.key === "c") return void document.body.classList.toggle("cities-hidden");
    if (e.key === "o") return ctx.layers.setOverlay(!ctx.layers.overlay);
    if (e.key === "b") {
      const order = ["none", "streets", "sat"] as const;
      return ctx.layers.setBasemap(order[(order.indexOf(ctx.layers.basemap) + 1) % 3]);
    }
    const m = MODES.find((x) => x.key === e.key.toLowerCase());
    if (m) void setMode(m.id);
  });

  // ---- panel toggle, about
  $("#panel-toggle").addEventListener("click", () => document.body.classList.toggle("panel-hidden"));
  $("#about-open").addEventListener("click", () => $<HTMLDialogElement>("#about").showModal());
  $("#about-close").addEventListener("click", () => $<HTMLDialogElement>("#about").close());
  const t = data.metrics.totals;
  $("#about-stats").textContent =
    `${t.itinereSegments.toLocaleString("en-GB")} segments, ${t.itinereKm.toLocaleString("en-GB")} km (Itiner-e); ${t.harvardLines.toLocaleString("en-GB")} lines, ${t.harvardKm.toLocaleString("en-GB")} km (DARMC 2008). Data built ${data.metrics.generated}.`;

  window.addEventListener("hashchange", () => {
    const hs = parseHash();
    const changed = hs.origin !== ctx.state.origin || hs.speed !== ctx.state.speed;
    ctx.state.origin = hs.origin;
    ctx.state.speed = hs.speed;
    if (changed && current?.id === hs.mode) {
      // re-enter the mode so it picks up the new origin
      const m = current;
      current = null;
      m.exit(ctx);
      ctx.panel.replaceChildren();
    }
    void setMode(hs.mode);
  });
  await setMode(init.mode);
}

main().catch((err) => {
  console.error(err);
  const l = document.querySelector("#loading span");
  if (l) l.textContent = `Could not start: ${(err as Error).message}`;
});
