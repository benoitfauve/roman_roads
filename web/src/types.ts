import type { Map as MLMap } from "maplibre-gl";
import type { City, Data } from "./data";
import type { Layers } from "./layers";

export interface Ctx {
  data: Data;
  map: MLMap;
  /** ids of the main glow layers on the Itiner-e source */
  glow: string[];
  panel: HTMLElement;
  canvas: HTMLCanvasElement;
  /** shared state across modes */
  state: { origin: string; speed: number };
  setHash: () => void;
  toast: (msg: string) => void;
  tooltip: (html: string | null, x?: number, y?: number) => void;
  /** global basemap and 2008 overlay switches */
  layers: Layers;
}

export interface Mode {
  id: string;
  label: string;
  key: string;
  kind: "map" | "canvas";
  blurb: string;
  enter(ctx: Ctx): void | Promise<void>;
  exit(ctx: Ctx): void;
  /** called when a city is picked in the command palette */
  pickCity?(ctx: Ctx, city: City): void;
}
