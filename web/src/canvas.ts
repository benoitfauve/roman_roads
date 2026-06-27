/** Pan / zoom canvas used by the schematic modes (warp, metro, Peutinger). */
export interface View {
  /** world -> screen: sx = x * k + tx */
  k: number;
  tx: number;
  ty: number;
}

export class CanvasView {
  readonly ctx: CanvasRenderingContext2D;
  view: View = { k: 1, tx: 0, ty: 0 };
  private raf = 0;
  private dirty = true;
  private listeners: [string, EventListener, EventTarget][] = [];
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  w = 0;
  h = 0;
  /** horizontal scroll mode: wheel pans along x instead of zooming (Peutinger strip) */
  wheelPans = false;
  onHover?: (wx: number, wy: number, sx: number, sy: number) => void;
  onClick?: (wx: number, wy: number) => void;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private draw: (c: CanvasView, t: number) => boolean | void,
  ) {
    this.ctx = canvas.getContext("2d")!;
    this.resize();
    let drag: { x: number; y: number; tx: number; ty: number; moved: boolean } | null = null;
    this.on(window, "resize", () => {
      this.resize();
      this.invalidate();
    });
    this.on(canvas, "pointerdown", (e) => {
      const p = e as PointerEvent;
      drag = { x: p.clientX, y: p.clientY, tx: this.view.tx, ty: this.view.ty, moved: false };
      canvas.setPointerCapture(p.pointerId);
    });
    this.on(canvas, "pointermove", (e) => {
      const p = e as PointerEvent;
      if (drag) {
        const dx = p.clientX - drag.x,
          dy = p.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
        this.view.tx = drag.tx + dx;
        this.view.ty = this.wheelPans ? this.view.ty : drag.ty + dy;
        this.invalidate();
      } else if (this.onHover) {
        const [wx, wy] = this.toWorld(p.offsetX, p.offsetY);
        this.onHover(wx, wy, p.clientX, p.clientY);
      }
    });
    this.on(canvas, "pointerup", (e) => {
      const p = e as PointerEvent;
      if (drag && !drag.moved && this.onClick) {
        const [wx, wy] = this.toWorld(p.offsetX, p.offsetY);
        this.onClick(wx, wy);
      }
      drag = null;
    });
    this.on(
      canvas,
      "wheel",
      (e) => {
        const w = e as WheelEvent;
        w.preventDefault();
        if (this.wheelPans && !w.ctrlKey) {
          this.view.tx -= (Math.abs(w.deltaY) > Math.abs(w.deltaX) ? w.deltaY : w.deltaX) * 1.2;
        } else {
          const f = Math.exp(-w.deltaY * 0.0015);
          this.zoomAt(w.offsetX, w.offsetY, f);
        }
        this.invalidate();
      },
      { passive: false },
    );
    const loop = (t: number): void => {
      this.raf = requestAnimationFrame(loop);
      if (!this.dirty) return;
      this.dirty = false;
      const c = this.ctx;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const again = this.draw(this, t);
      if (again) this.dirty = true;
    };
    this.raf = requestAnimationFrame(loop);
  }

  private on(target: EventTarget, type: string, fn: EventListener, opts?: AddEventListenerOptions): void {
    target.addEventListener(type, fn, opts);
    this.listeners.push([type, fn, target]);
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.w = r.width;
    this.h = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
  }

  zoomAt(sx: number, sy: number, f: number): void {
    const k = Math.min(Math.max(this.view.k * f, 0.05), 5000);
    const r = k / this.view.k;
    this.view.tx = sx - (sx - this.view.tx) * r;
    this.view.ty = sy - (sy - this.view.ty) * r;
    this.view.k = k;
  }

  /** Fit a world bounding box into the canvas with padding. */
  fit(x0: number, y0: number, x1: number, y1: number, pad = 40): void {
    const k = Math.min((this.w - 2 * pad) / (x1 - x0), (this.h - 2 * pad) / (y1 - y0));
    this.view = { k, tx: (this.w - k * (x0 + x1)) / 2, ty: (this.h - k * (y0 + y1)) / 2 };
    this.invalidate();
  }

  toWorld(sx: number, sy: number): [number, number] {
    return [(sx - this.view.tx) / this.view.k, (sy - this.view.ty) / this.view.k];
  }

  invalidate(): void {
    this.dirty = true;
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    for (const [type, fn, target] of this.listeners) target.removeEventListener(type, fn);
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}

/** Equirectangular projection used by all canvas modes (y down). */
export const COS40 = Math.cos((40 * Math.PI) / 180);
export const project = (lon: number, lat: number): [number, number] => [lon * COS40, -lat];

export function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
