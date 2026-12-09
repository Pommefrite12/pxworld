import { outline, type Seg } from "@/lib/puzzle/shape";

/**
 * The browser side of the puzzle, without React: the camera, the chunks the screen needs, the sprites, the drawing and the swap.
 *
 * What the browser knows (and what it does not): for each slot it sees, the id of the piece lying there, whether it is at its place, the piece's
 * shape, and its sprite (grey, or colour for a piece at its place). It never learns where a piece belongs: the server does not send it.
 *
 * Drawing: each piece is cut ONCE, as a vector (a smooth Bézier outline, never a stair), into a small bitmap at the resolution the screen needs
 * (`lod`: a power of two ≥ device pixels per art pixel), and the frame is then a few thousand cheap blits. Far out, one overview image stands in.
 */
export interface PlacePoint { id: string; x: number; y: number }
export interface PuzzleInfo {
  status: "draft" | "open" | "paused" | "complete";
  pw: number; ph: number; n: number; chunk: number; chunks: number; margin: number; sprite: number;
  pieces: number; locked: number; swaps: number; players: number; places: PlacePoint[];
}
export interface Me { signedIn: boolean; username?: string; emailConfirmed?: boolean; staff?: boolean; free_available?: boolean; paid_moves?: number; swaps?: number; placed?: number }
export type ToastKind = "ok" | "info" | "error";
export interface Toast { kind: ToastKind; code: string; n?: number; id: number }
export interface UiState { info: PuzzleInfo | null; me: Me | null; selected: number | null; piecesMode: boolean; busy: boolean; toast: Toast | null; failed: string | null; scale: number; preview: boolean }

interface ChunkState { id: number; v: number; p: Int32Array; l: Uint8Array; s: string[]; atlasV: number; atlas: ImageBitmap | null; loadingAtlas: boolean }
interface Sprite { bm: ImageBitmap; idx: number; colored: boolean }
interface Anim { a: number; b: number; pa: number; pb: number; t0: number; dur: number }

const BG = "#190921", TABLE = "#2b1640", GOLD = "#d6ab72", CYAN = "#55c7d1";
const MIN_PIECE_PX = 13;                 // below this many screen pixels per piece, the overview stands in for the pieces
const MAX_SCALE = 14;
const PAD = 3;                           // art pixels around a piece's window kept for its shadow
const CACHE_BYTES = 110 * 1024 * 1024;
const POLL_MS = 4000;

const pathCache = new Map<string, Path2D>();
function shapePath(code: string, n: number): Path2D {
  const key = `${code}:${n}`;
  let p = pathCache.get(key);
  if (p) return p;
  p = new Path2D();
  for (const s of outline(code) as Seg[]) {
    if (s[0] === "M") p.moveTo(s[1] * n, s[2] * n);
    else if (s[0] === "L") p.lineTo(s[1] * n, s[2] * n);
    else if (s[0] === "C") p.bezierCurveTo(s[1] * n, s[2] * n, s[3] * n, s[4] * n, s[5] * n, s[6] * n);
    else p.closePath();
  }
  if (pathCache.size > 20000) pathCache.clear();
  pathCache.set(key, p);
  return p;
}

const ease = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export class PuzzleEngine {
  private ctx: CanvasRenderingContext2D;
  private info: PuzzleInfo | null = null;
  private me: Me | null = null;
  private overview: ImageBitmap | null = null;
  private chunks = new Map<number, ChunkState>();
  private sprites = new Map<number, Sprite>();
  private shapes = new Map<number, string>();
  private bitmaps = new Map<string, HTMLCanvasElement>();
  private bitmapBytes = 0;
  private bitmapLod = 0;
  private cam = { x: 0, y: 0, s: 0.5 };
  private w = 0; private h = 0; private dpr = 1;
  private selected: number | null = null;
  private hover: number | null = null;
  private anim: Anim | null = null;
  private flashes = new Map<number, number>();
  private toast: Toast | null = null;
  private toastSeq = 0;
  private busy = false;
  private failed: string | null = null;
  private dirty = true;
  private raf = 0;
  private poll = 0;
  private overviewAt = 0;
  private destroyed = false;
  private placed = false;
  private again = false;
  /** The administrator's preview: the finished picture (nothing is read from or written to the game). Moves are disabled while it is on. */
  private preview = false;
  private pointers = new Map<number, { x: number; y: number }>();
  private drag: { x: number; y: number; cx: number; cy: number; moved: number; t: number } | null = null;
  private pinch: { d: number; s: number } | null = null;
  private unsub: Array<() => void> = [];

  constructor(private canvas: HTMLCanvasElement, private onUi: (u: UiState) => void) {
    this.ctx = canvas.getContext("2d", { alpha: false })!;
  }

  /* ---------------------------------------------------------------- lifecycle */

  async start(): Promise<void> {
    this.bind();
    try {
      const [info, me] = await Promise.all([this.getJson<PuzzleInfo>("/api/puzzle/state"), this.getJson<Me>("/api/puzzle/me")]);
      this.info = info; this.me = me;
      if (this.w > 0) { this.fit(); this.placed = true; }
    } catch (e) {
      this.failed = (e as Error).message === "puzzle_not_ready" ? "notReady" : "loadFailed";
      this.emit(); return;
    }
    if (this.destroyed) return;
    this.emit(); this.requestRender();
    void this.loadOverview();
    this.poll = window.setInterval(() => void this.tick(), POLL_MS);
  }

  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf); clearInterval(this.poll);
    this.unsub.forEach((f) => f());
  }

  setSize(w: number, h: number, dpr: number): void {
    this.w = w; this.h = h; this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(w * dpr)); this.canvas.height = Math.max(1, Math.round(h * dpr));
    if (this.info && !this.placed) { this.fit(); this.placed = true; }
    this.clampCamera(); this.emit(); this.requestRender();
    void this.tick();
  }

  /* ---------------------------------------------------------------- the camera */

  private world(): { w: number; h: number } { return { w: this.info!.pw * this.info!.n, h: this.info!.ph * this.info!.n }; }
  private fitScale(): number { const { w, h } = this.world(); return Math.min(this.w / w, this.h / h) || 0.5; }
  private clampCamera(): void {
    if (!this.info) return;
    const { w, h } = this.world(), c = this.cam;
    c.s = Math.min(MAX_SCALE, Math.max(this.fitScale() * 0.98, c.s));
    const hw = this.w / 2 / c.s, hh = this.h / 2 / c.s;
    c.x = hw * 2 >= w ? w / 2 : Math.min(w - hw, Math.max(hw, c.x));
    c.y = hh * 2 >= h ? h / 2 : Math.min(h - hh, Math.max(hh, c.y));
  }
  private toScreen(ax: number, ay: number): [number, number] { return [(ax - this.cam.x) * this.cam.s + this.w / 2, (ay - this.cam.y) * this.cam.s + this.h / 2]; }
  private toWorld(sx: number, sy: number): [number, number] { return [this.cam.x + (sx - this.w / 2) / this.cam.s, this.cam.y + (sy - this.h / 2) / this.cam.s]; }

  zoomBy(f: number, sx = this.w / 2, sy = this.h / 2): void {
    if (!this.info) return;
    const [wx, wy] = this.toWorld(sx, sy);
    this.cam.s *= f; this.clampCamera();
    this.cam.x = wx - (sx - this.w / 2) / this.cam.s; this.cam.y = wy - (sy - this.h / 2) / this.cam.s;
    this.clampCamera(); this.afterMove();
  }
  panBy(dx: number, dy: number): void { this.cam.x += dx / this.cam.s; this.cam.y += dy / this.cam.s; this.clampCamera(); this.afterMove(); }
  fit(): void { if (!this.info) return; this.cam = { x: this.world().w / 2, y: this.world().h / 2, s: this.fitScale() }; this.afterMove(); }
  /** Centres on a point of the picture (art px) at a playable zoom. */
  goTo(x: number, y: number, pieceSide = 70): void {
    if (!this.info) return;
    this.cam = { x, y, s: Math.min(MAX_SCALE, Math.max(this.fitScale(), pieceSide / this.info.n)) };
    this.clampCamera(); this.afterMove();
  }
  private afterMove(): void { this.emit(); this.requestRender(); void this.tick(); }
  get piecesMode(): boolean { return !!this.info && this.cam.s * this.info.n >= MIN_PIECE_PX; }

  /* ---------------------------------------------------------------- the network */

  private async getJson<T>(url: string): Promise<T> {
    const r = await fetch(url, { credentials: "same-origin" });
    const j = (await r.json().catch(() => ({}))) as T & { error?: string };
    if (!r.ok) throw new Error(j.error ?? `http_${r.status}`);
    return j;
  }

  private async loadOverview(): Promise<void> {
    try {
      const r = await fetch(`/api/puzzle/overview${this.preview ? "?preview=1" : ""}`, { credentials: "same-origin" });
      if (!r.ok) return;
      const bm = await createImageBitmap(await r.blob());
      this.overview?.close(); this.overview = bm; this.overviewAt = Date.now(); this.requestRender();
    } catch { /* the overview is a courtesy */ }
  }

  /** The chunks the screen shows (a ring around the view, so that a drag finds them ready). */
  private visibleChunkIds(ring = 1): number[] {
    const i = this.info!, per = i.chunk * i.n, across = Math.ceil(i.pw / i.chunk), down = Math.ceil(i.ph / i.chunk);
    const [x0, y0] = this.toWorld(0, 0), [x1, y1] = this.toWorld(this.w, this.h);
    const c0 = Math.max(0, Math.floor(x0 / per) - ring + 1), c1 = Math.min(across - 1, Math.floor(x1 / per) + ring - 1);
    const r0 = Math.max(0, Math.floor(y0 / per) - ring + 1), r1 = Math.min(down - 1, Math.floor(y1 / per) + ring - 1);
    const ids: number[] = [];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) ids.push(r * across + c);
    return ids.slice(0, 24);
  }

  private tickBusy = false;
  /** One round: refresh the visible chunks (only the ones that changed come back), then their sprites. In the overview: the overview itself, now and then. */
  async tick(force = false): Promise<void> {
    if (this.destroyed || !this.info || (typeof document !== "undefined" && document.hidden && !force)) return;
    if (this.tickBusy) { this.again = true; return; }
    this.tickBusy = true;
    try {
      if (!this.piecesMode) { if (Date.now() - this.overviewAt > 15_000) await this.loadOverview(); return; }
      const ids = this.visibleChunkIds();
      if (ids.length === 0) return;
      const have = ids.filter((id) => this.chunks.has(id)).map((id) => `${id}:${this.chunks.get(id)!.v}`).join(",");
      const j = await this.getJson<{ status: PuzzleInfo["status"]; chunks: { id: number; v: number; p: number[]; l: string; s: string[] }[] }>(`/api/puzzle/chunks?ids=${ids.join(",")}${have ? `&have=${have}` : ""}${this.preview ? "&preview=1" : ""}`);
      if (this.info.status !== j.status) { this.info.status = j.status; this.emit(); }
      for (const c of j.chunks) this.apply(c);
      await Promise.all(ids.map((id) => this.ensureAtlas(id)));
      this.requestRender();
    } catch (e) {
      const m = (e as Error).message;
      if (m === "rate_limited") this.say("error", "slowDown");
    } finally { this.tickBusy = false; if (this.again) { this.again = false; void this.tick(force); } }
  }

  private apply(c: { id: number; v: number; p: number[]; l: string; s: string[] }): void {
    const prev = this.chunks.get(c.id);
    const st: ChunkState = { id: c.id, v: c.v, p: Int32Array.from(c.p), l: Uint8Array.from(c.l, (ch) => (ch === "1" ? 1 : 0)), s: c.s, atlasV: prev?.atlasV ?? -1, atlas: prev?.atlas ?? null, loadingAtlas: false };
    this.chunks.set(c.id, st);
    c.p.forEach((piece, i) => { if (piece >= 0 && c.s[i]) this.shapes.set(piece, c.s[i]!); });
  }

  private async ensureAtlas(id: number): Promise<void> {
    const ch = this.chunks.get(id);
    if (!ch || ch.atlasV === ch.v || ch.loadingAtlas) return;
    ch.loadingAtlas = true;
    const v = ch.v, snapP = ch.p.slice(), snapL = ch.l.slice();
    try {
      const r = await fetch(`/api/puzzle/atlas/${id}?v=${v}${this.preview ? "&preview=1" : ""}`, { credentials: "same-origin" });
      if (r.status === 409) { this.chunks.delete(id); return; }      // the chunk moved on: it will be asked for again
      if (!r.ok) return;
      const bm = await createImageBitmap(await r.blob());
      const cur = this.chunks.get(id);
      if (!cur) return;
      cur.atlas?.close(); cur.atlas = bm; cur.atlasV = v;
      snapP.forEach((piece, i) => {
        if (piece < 0) return;
        const old = this.sprites.get(piece), colored = snapL[i] === 1;
        if (!old || colored || !old.colored) this.sprites.set(piece, { bm, idx: i, colored });
      });
    } finally { const cur = this.chunks.get(id); if (cur) cur.loadingAtlas = false; this.requestRender(); }
  }

  /* ---------------------------------------------------------------- reading the board */

  private locate(slot: number): { ch: ChunkState | undefined; idx: number } {
    const i = this.info!, col = slot % i.pw, row = Math.floor(slot / i.pw), cc = Math.floor(col / i.chunk), cr = Math.floor(row / i.chunk), across = Math.ceil(i.pw / i.chunk);
    return { ch: this.chunks.get(cr * across + cc), idx: (row - cr * i.chunk) * i.chunk + (col - cc * i.chunk) };
  }
  private pieceAt(slot: number): number { const { ch, idx } = this.locate(slot); return ch ? ch.p[idx]! : -1; }
  private lockedAt(slot: number): boolean { const { ch, idx } = this.locate(slot); return ch ? ch.l[idx] === 1 : false; }

  /* ---------------------------------------------------------------- drawing */

  requestRender(): void { this.dirty = true; if (!this.raf && !this.destroyed) this.raf = requestAnimationFrame(() => { this.raf = 0; this.frame(); }); }

  private lod(): number { return Math.min(16, Math.max(1, 2 ** Math.ceil(Math.log2(Math.max(1, this.cam.s * this.dpr))))); }

  /** One piece, cut along its own outline, at `lod` bitmap pixels per art pixel; with the drop shadow baked in when it is not at its place. */
  private bitmapFor(piece: number, lod: number): HTMLCanvasElement | null {
    const sp = this.sprites.get(piece), shape = this.shapes.get(piece);
    if (!sp || !shape) return null;
    const key = `${piece}:${sp.colored ? 1 : 0}`;
    if (lod !== this.bitmapLod) { this.bitmaps.clear(); this.bitmapBytes = 0; this.bitmapLod = lod; }
    const hit = this.bitmaps.get(key);
    if (hit) { this.bitmaps.delete(key); this.bitmaps.set(key, hit); return hit; }
    const i = this.info!, n = i.n, m = i.margin, win = i.sprite, side = Math.ceil((win + 2 * PAD) * lod);
    const cv = document.createElement("canvas"); cv.width = side; cv.height = side;
    const g = cv.getContext("2d")!, path = shapePath(shape, n);
    g.scale(lod, lod); g.translate(PAD + m, PAD + m);
    if (!sp.colored) { g.save(); g.shadowColor = "rgba(8,2,14,.62)"; g.shadowBlur = 2.6 * lod; g.shadowOffsetX = 1 * lod; g.shadowOffsetY = 1.4 * lod; g.fillStyle = "#222"; g.fill(path); g.restore(); }
    g.save(); g.clip(path);
    g.imageSmoothingEnabled = false;
    const cols = i.chunk, ox = (sp.idx % cols) * win, oy = Math.floor(sp.idx / cols) * win;
    g.drawImage(sp.bm, ox, oy, win, win, -m, -m, win, win);
    g.restore();
    // the outline is a hairline of about a device pixel at the sprite's resolution; a grey piece gets a darker one and a soft highlight inside
    g.lineJoin = "round"; g.lineWidth = (sp.colored ? 1.1 : 1.6) / lod;
    g.strokeStyle = sp.colored ? "rgba(16,5,24,.22)" : "rgba(16,5,24,.8)"; g.stroke(path);
    if (!sp.colored) { g.save(); g.clip(path); g.strokeStyle = "rgba(255,255,255,.16)"; g.lineWidth = 3 / lod; g.translate(1 / lod, 1.5 / lod); g.stroke(path); g.restore(); }
    this.bitmaps.set(key, cv); this.bitmapBytes += side * side * 4;
    while (this.bitmapBytes > CACHE_BYTES && this.bitmaps.size > 1) { const [k, v] = this.bitmaps.entries().next().value as [string, HTMLCanvasElement]; this.bitmaps.delete(k); this.bitmapBytes -= v.width * v.height * 4; }
    return cv;
  }

  private drawPiece(piece: number, ax: number, ay: number, lod: number, o: { scale?: number; alpha?: number } = {}): boolean {
    const bm = this.bitmapFor(piece, lod);
    if (!bm) return false;
    const i = this.info!, s = this.cam.s, k = (o.scale ?? 1), off = i.margin + PAD, side = bm.width / lod;
    const [sx, sy] = this.toScreen(ax - off, ay - off), g = this.ctx;
    if (k !== 1 || o.alpha !== undefined) {
      const cx = sx + (off + i.n / 2) * s, cy = sy + (off + i.n / 2) * s;
      g.save(); if (o.alpha !== undefined) g.globalAlpha = o.alpha;
      g.translate(cx, cy); g.scale(k, k); g.drawImage(bm, -(off + i.n / 2) * s, -(off + i.n / 2) * s, side * s, side * s); g.restore();
    } else g.drawImage(bm, sx, sy, side * s, side * s);
    return true;
  }

  private ring(slot: number, style: { color: string; width: number; dash?: number[]; glow?: string; dx?: number; dy?: number; lift?: number }): void {
    const piece = this.pieceAt(slot), shape = this.shapes.get(piece);
    if (!shape || !this.info) return;
    const n = this.info.n, col = slot % this.info.pw, row = Math.floor(slot / this.info.pw), g = this.ctx, s = this.cam.s;
    const [sx, sy] = this.toScreen(col * n + (style.dx ?? 0), row * n + (style.dy ?? 0));
    g.save(); g.translate(sx, sy); g.scale(s, s); g.lineJoin = "round";
    if (style.glow) { g.shadowColor = style.glow; g.shadowBlur = 20; }
    g.strokeStyle = style.color; g.lineWidth = style.width / s; if (style.dash) g.setLineDash(style.dash.map((d) => d / s));
    g.stroke(shapePath(shape, n)); g.restore();
  }

  private frame(): void {
    if (this.destroyed || !this.info) { this.dirty = false; return; }
    const g = this.ctx, i = this.info, n = i.n, s = this.cam.s, now = performance.now();
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = BG; g.fillRect(0, 0, this.w, this.h);
    const { w: ww, h: wh } = this.world(), [x0, y0] = this.toScreen(0, 0), [x1, y1] = this.toScreen(ww, wh);
    g.fillStyle = TABLE; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    if (this.overview) { g.imageSmoothingEnabled = s < 3; g.drawImage(this.overview, x0, y0, x1 - x0, y1 - y0); }
    g.strokeStyle = "rgba(214,171,114,.55)"; g.lineWidth = 1.5; g.strokeRect(x0, y0, x1 - x0, y1 - y0);

    let moving = false;
    if (this.piecesMode) {
      const lod = this.lod(), [wx0, wy0] = this.toWorld(0, 0), [wx1, wy1] = this.toWorld(this.w, this.h);
      const c0 = Math.max(0, Math.floor(wx0 / n) - 1), c1 = Math.min(i.pw - 1, Math.floor(wx1 / n) + 1), r0 = Math.max(0, Math.floor(wy0 / n) - 1), r1 = Math.min(i.ph - 1, Math.floor(wy1 / n) + 1);
      const skip = new Set<number>(); if (this.anim) { skip.add(this.anim.a); skip.add(this.anim.b); }
      g.imageSmoothingEnabled = true;
      for (let pass = 0; pass < 2; pass++) for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const slot = r * i.pw + c;
        if (skip.has(slot) || slot === this.selected) continue;
        const piece = this.pieceAt(slot), locked = this.lockedAt(slot);
        if (piece < 0 || locked !== (pass === 1)) continue;
        if (!this.drawPiece(piece, c * n, r * n, lod)) { const [px, py] = this.toScreen(c * n, r * n); g.fillStyle = locked ? "#46305f" : "#3a2a50"; g.fillRect(px + 1, py + 1, n * s - 2, n * s - 2); }
      }
      // flashes on the pieces that have just found their place
      for (const [slot, t0] of this.flashes) {
        const age = Math.max(0, (now - t0) / 900);
        if (age >= 1) { this.flashes.delete(slot); continue; }
        moving = true;
        this.ring(slot, { color: `rgba(214,171,114,${1 - age})`, width: 3 + 6 * age, glow: "rgba(214,171,114,.9)" });
      }
      // the swap in flight
      if (this.anim) {
        const a = this.anim, t = Math.min(1, (now - a.t0) / a.dur), e = ease(t);
        const pos = (slot: number): [number, number] => [(slot % i.pw) * n, Math.floor(slot / i.pw) * n];
        const [ax, ay] = pos(a.a), [bx, by] = pos(a.b), lift = 1 + 0.08 * Math.sin(Math.PI * t);
        this.drawPiece(a.pb, bx + (ax - bx) * e, by + (ay - by) * e, lod, { scale: lift });   // the piece now in slot a came from slot b
        this.drawPiece(a.pa, ax + (bx - ax) * e, ay + (by - ay) * e, lod, { scale: lift });
        if (t >= 1) this.anim = null; else moving = true;
      }
      // the selected piece: lifted, with a gold ring
      if (this.selected !== null) {
        const sel = this.selected, piece = this.pieceAt(sel);
        if (piece >= 0) {
          const bob = 1.05 + 0.015 * Math.sin(now / 220);
          this.drawPiece(piece, (sel % i.pw) * n, Math.floor(sel / i.pw) * n, lod, { scale: bob });
          this.ring(sel, { color: GOLD, width: 3, glow: "rgba(214,171,114,.85)" });
          moving = true;
        }
      } else if (this.hover !== null && !this.lockedAt(this.hover) && this.pieceAt(this.hover) >= 0) this.ring(this.hover, { color: "rgba(241,232,223,.85)", width: 2, dash: [6, 4] });
      if (this.selected !== null && this.hover !== null && this.hover !== this.selected && !this.lockedAt(this.hover)) this.ring(this.hover, { color: CYAN, width: 3, glow: "rgba(85,199,209,.7)" });
    }
    this.dirty = false;
    if (moving) this.requestRender();
  }

  /* ---------------------------------------------------------------- the player's gestures */

  private bind(): void {
    const c = this.canvas, on = <K extends keyof HTMLElementEventMap>(t: K, f: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => { c.addEventListener(t, f as EventListener, opts); this.unsub.push(() => c.removeEventListener(t, f as EventListener)); };
    const pos = (e: PointerEvent | WheelEvent | MouseEvent): [number, number] => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    on("pointerdown", (e) => {
      c.setPointerCapture(e.pointerId);
      const [x, y] = pos(e); this.pointers.set(e.pointerId, { x, y });
      if (this.pointers.size === 2) { const [p, q] = [...this.pointers.values()]; this.pinch = { d: Math.hypot(p!.x - q!.x, p!.y - q!.y), s: this.cam.s }; this.drag = null; }
      else if (this.pointers.size === 1) this.drag = { x, y, cx: this.cam.x, cy: this.cam.y, moved: 0, t: performance.now() };
    });
    on("pointermove", (e) => {
      const [x, y] = pos(e);
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x, y });
      if (this.pinch && this.pointers.size === 2) {
        const [p, q] = [...this.pointers.values()], d = Math.hypot(p!.x - q!.x, p!.y - q!.y), mx = (p!.x + q!.x) / 2, my = (p!.y + q!.y) / 2;
        this.zoomBy((this.pinch.s * d / this.pinch.d) / this.cam.s, mx, my);
      } else if (this.drag && this.pointers.size === 1) {
        const dx = x - this.drag.x, dy = y - this.drag.y; this.drag.moved = Math.max(this.drag.moved, Math.hypot(dx, dy));
        if (this.drag.moved > 6) { this.cam.x = this.drag.cx - dx / this.cam.s; this.cam.y = this.drag.cy - dy / this.cam.s; this.clampCamera(); this.requestRender(); }
      }
      if (e.pointerType === "mouse" && this.piecesMode && !this.drag?.moved) { const h = this.slotAt(x, y); if (h !== this.hover) { this.hover = h; this.requestRender(); } }
    });
    const up = (e: PointerEvent) => {
      const [x, y] = pos(e), d = this.drag;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (d && this.pointers.size === 0) {
        this.drag = null;
        if (d.moved <= 6 && performance.now() - d.t < 600) this.tap(x, y); else this.afterMove();
      }
    };
    on("pointerup", up); on("pointercancel", (e) => { this.pointers.delete(e.pointerId); this.drag = null; this.pinch = null; });
    on("pointerleave", () => { if (this.hover !== null) { this.hover = null; this.requestRender(); } });
    on("wheel", (e) => { e.preventDefault(); const [x, y] = pos(e); this.zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0015)), x, y); }, { passive: false });
    on("keydown", (e) => {
      const step = 60;
      const k = e.key;
      if (k === "ArrowLeft") this.panBy(-step, 0); else if (k === "ArrowRight") this.panBy(step, 0); else if (k === "ArrowUp") this.panBy(0, -step); else if (k === "ArrowDown") this.panBy(0, step);
      else if (k === "+" || k === "=") this.zoomBy(1.4); else if (k === "-" || k === "_") this.zoomBy(1 / 1.4);
      else if (k === "Escape") { this.selected = null; this.emit(); this.requestRender(); } else return;
      e.preventDefault();
    });
  }

  private slotAt(sx: number, sy: number): number | null {
    if (!this.info) return null;
    const [wx, wy] = this.toWorld(sx, sy), col = Math.floor(wx / this.info.n), row = Math.floor(wy / this.info.n);
    return col < 0 || row < 0 || col >= this.info.pw || row >= this.info.ph ? null : row * this.info.pw + col;
  }

  private tap(sx: number, sy: number): void {
    const i = this.info;
    if (!i) return;
    if (!this.piecesMode) { const [wx, wy] = this.toWorld(sx, sy); this.goTo(wx, wy, 60); return; }   // a tap on the overview zooms in there
    if (this.preview) return;                                   // the finished picture is for looking at: nothing to pick
    const slot = this.slotAt(sx, sy);
    if (slot === null || this.busy) return;
    if (i.status !== "open") { this.say("info", i.status === "complete" ? "complete" : "paused"); return; }
    if (this.pieceAt(slot) < 0) return;
    if (this.lockedAt(slot)) { this.say("info", "locked"); return; }
    if (this.selected === null) { this.selected = slot; this.emit(); this.requestRender(); return; }
    if (this.selected === slot) { this.selected = null; this.emit(); this.requestRender(); return; }
    void this.swap(this.selected, slot);
  }

  /* ---------------------------------------------------------------- the swap */

  private async swap(a: number, b: number): Promise<void> {
    const me = this.me;
    if (!me?.signedIn) { this.say("error", "signInToPlay"); return; }
    if (me.emailConfirmed === false) { this.say("error", "verifyEmail"); return; }
    if (!me.free_available && !(me.paid_moves ?? 0)) { this.say("error", "noMoves"); this.selected = null; this.emit(); this.requestRender(); return; }
    const pa = this.pieceAt(a), pb = this.pieceAt(b);
    this.busy = true; this.emit();
    try {
      const r = await fetch("/api/puzzle/swap", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ a, b, ea: pa, eb: pb }) });
      const j = (await r.json().catch(() => ({}))) as { status?: string; error?: string; piece_a?: number; piece_b?: number; locked_a?: boolean; locked_b?: boolean; chunk_a?: number; chunk_b?: number; version_a?: number; version_b?: number; free_available?: boolean; paid_moves?: number };
      if (r.ok && j.status === "ok") {
        this.patch(a, j.piece_a!, !!j.locked_a, j.chunk_a!, j.version_a!);
        this.patch(b, j.piece_b!, !!j.locked_b, j.chunk_b!, j.version_b!);
        this.anim = { a, b, pa, pb, t0: performance.now(), dur: 320 };
        const n = (j.locked_a ? 1 : 0) + (j.locked_b ? 1 : 0);
        if (j.locked_a) this.flashes.set(a, performance.now() + 320); if (j.locked_b) this.flashes.set(b, performance.now() + 320);
        if (this.me) { this.me.free_available = j.free_available; this.me.paid_moves = j.paid_moves; this.me.swaps = (this.me.swaps ?? 0) + 1; this.me.placed = (this.me.placed ?? 0) + n; }
        if (this.info) { this.info.swaps += 1; this.info.locked += n; }
        this.selected = null;
        this.say(n > 0 ? "ok" : "info", n > 0 ? "placed" : "swapped", n);
        void this.tick(true);
      } else if (r.status === 409) {
        this.selected = null; this.say("info", j.error === "locked" ? "lockedNow" : "stale");
        for (const id of [j.chunk_a, j.chunk_b]) if (id !== undefined) this.chunks.delete(id);
        void this.tick(true);
      } else if (r.status === 403 && j.error === "no_moves") { if (this.me) { this.me.free_available = false; this.me.paid_moves = 0; } this.selected = null; this.say("error", "noMoves"); }
      else if (r.status === 401) { this.say("error", "signInToPlay"); }
      else if (r.status === 403 && j.error === "email_not_verified") { this.say("error", "verifyEmail"); }
      else if (r.status === 423) { if (this.info) this.info.status = "paused"; this.say("info", "paused"); }
      else if (r.status === 429) this.say("error", "slowDown");
      else this.say("error", "error");
    } catch { this.say("error", "error"); } finally { this.busy = false; this.emit(); this.requestRender(); }
  }

  /** Puts the answer of the server into our copy of the chunk (when it is exactly one version ahead; otherwise the chunk is asked for again). */
  private patch(slot: number, piece: number, locked: boolean, chunkId: number, version: number): void {
    const { ch, idx } = this.locate(slot);
    if (!ch || ch.id !== chunkId) return;
    if (ch.v + 1 !== version && ch.v !== version) { this.chunks.delete(chunkId); return; }
    ch.p[idx] = piece; ch.l[idx] = locked ? 1 : ch.l[idx]!; ch.v = version;
  }

  /** Where a slot's centre is on the canvas (CSS px), and what the engine knows of it: for the end-to-end tests and nothing else. */
  debugSlot(slot: number): { x: number; y: number; piece: number; locked: boolean } {
    const i = this.info!, [x, y] = this.toScreen((slot % i.pw) * i.n + i.n / 2, Math.floor(slot / i.pw) * i.n + i.n / 2);
    return { x, y, piece: this.pieceAt(slot), locked: this.lockedAt(slot) };
  }

  /* ---------------------------------------------------------------- the interface */

  say(kind: ToastKind, code: string, n?: number): void { this.toast = { kind, code, n, id: ++this.toastSeq }; this.emit(); }
  clearToast(): void { this.toast = null; this.emit(); }
  cancelSelection(): void { this.selected = null; this.emit(); this.requestRender(); }
  /** The administrator's preview of the finished picture, on or off. The server refuses anybody else (403), and the game's own state is never touched. */
  setPreview(on: boolean): void {
    if (on === this.preview || !this.info) return;
    this.preview = on; this.selected = null; this.anim = null;
    for (const c of this.chunks.values()) c.atlas?.close();
    this.chunks.clear(); this.sprites.clear(); this.shapes.clear(); this.bitmaps.clear(); this.bitmapBytes = 0;
    this.overview?.close(); this.overview = null; this.overviewAt = 0;
    void this.loadOverview(); void this.tick(true);
    this.emit(); this.requestRender();
  }
  /** After a sign-in or any change of the account. */
  async refreshMe(): Promise<void> { try { this.me = await this.getJson<Me>("/api/puzzle/me"); this.emit(); } catch { /* keep the old one */ } }

  private emit(): void {
    if (this.destroyed) return;
    this.onUi({ info: this.info, me: this.me, selected: this.selected, piecesMode: this.piecesMode, busy: this.busy, toast: this.toast, failed: this.failed, scale: this.cam.s, preview: this.preview });
  }
}
