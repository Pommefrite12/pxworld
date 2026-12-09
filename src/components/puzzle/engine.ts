import { outline, type Seg } from "@/lib/puzzle/shape";

/**
 * The browser side of the puzzle, without React: the camera, the chunks the screen needs, the sprites, the drawing and the swap.
 *
 * What the browser knows (and what it does not): for each slot it sees, the id of the piece lying there, whether it is at its place, the piece's
 * shape, and its sprite (grey, or colour for a piece at its place). It never learns where a piece belongs: the server does not send it.
 *
 * Drawing: a piece is cut as a vector (a smooth Bézier outline, never a stair) and painted onto the "layer" of its chunk: one canvas per chunk and
 * per pass (loose pieces, then placed ones), at the resolution the screen needs (`lod`: a power of two near the device pixels per art pixel).
 * A frame is then a few dozen blits whatever the number of pieces; the layers are painted a few milliseconds per frame, centre first, and only the
 * cells that changed are painted again. Zoomed right in (few pieces on screen) the pieces are cut one by one at full sharpness instead.
 * Far out, one overview image stands in.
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
interface Cut { cv: HTMLCanvasElement; lod: number }
/** The picture of one chunk's loose pieces (pass 0) or placed pieces (pass 1), with a margin all round for the tabs that stick out. */
interface Layer {
  id: number; pass: 0 | 1; lod: number;
  cv: HTMLCanvasElement | null; g: CanvasRenderingContext2D | null; bytes: number;
  shown: Int32Array; col: Uint8Array; count: number;       // per cell: the piece painted there (−1: nothing), from a coloured sprite or not; how many cells hold one
  epoch: number; dirty: number[]; di: number;              // the cells to paint again (from `di` on), found when the data was at `epoch`
  under: Layer | null;                                     // the previous picture, shown until this one is finished
  used: number;
}
interface Anim { a: number; b: number; pa: number; pb: number; t0: number; dur: number }

const BG = "#190921", TABLE = "#2b1640", GOLD = "#d6ab72", CYAN = "#55c7d1";
const MIN_PIECE_PX = 18;                 // below this many screen pixels per piece, the overview stands in for the pieces (a screen then holds at most ~3 000 pieces)
const MAX_SCALE = 14;
const PAD = 3;                           // art pixels around a piece's window kept for its shadow
const CACHE_BYTES = 110 * 1024 * 1024;
const POLL_MS = 4000;
const BUDGET_MS = 9;                     // the most a frame spends cutting new pieces: the rest waits for the next frame, with the overview showing through
const TICK_GAP_MS = 150;                 // at most one round of requests per this many ms while the camera moves
const MAX_CHUNKS_PER_ROUND = 64;
const LAYER_MAX_LOD = 4;                 // beyond this the screen holds few pieces: they are cut one by one (a layer at lod 16 would weigh 77 MB)
const REPAINT_ALL_ABOVE = 64;            // a layer with more changed cells than this is painted again from scratch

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
  private bitmaps = new Map<string, Cut>();       // the pieces already cut, by piece, colour and resolution (least recently used first)
  private bitmapBytes = 0;
  private frameEnd = 0;                            // when the current frame must stop cutting new pieces
  private pendingCut = false;                      // some pieces were left for the next frame
  private tickAt = 0;
  private tickTimer = 0;
  private emitQueued = false;
  private layers = new Map<string, Layer>();
  private layerBytes = 0;
  private dataEpoch = 1;                           // goes up whenever what the layers show may have changed
  private hiddenKey = "";
  private frameNo = 0;
  private lastFrameAt = 0;
  private continued = false;                      // the previous frame left work for this one
  private curLod = 1;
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
    cancelAnimationFrame(this.raf); clearInterval(this.poll); clearTimeout(this.tickTimer);
    this.unsub.forEach((f) => f());
    this.dropLayers();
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
  private afterMove(): void { this.emit(); this.requestRender(); this.scheduleTick(); }
  /** While the camera moves, ask the server at most every TICK_GAP_MS (the first time at once, the last one a little later). */
  private scheduleTick(): void {
    const wait = TICK_GAP_MS - (performance.now() - this.tickAt);
    if (wait <= 0) { this.tickAt = performance.now(); void this.tick(); }
    else if (!this.tickTimer) this.tickTimer = window.setTimeout(() => { this.tickTimer = 0; this.tickAt = performance.now(); void this.tick(); }, wait);
  }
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

  /**
   * The chunks the screen shows, `extra` chunks further out all round, the ones near the middle first. `pad` is a margin in art px
   * (a layer reaches that far beyond its chunk).
   */
  private chunkRange(extra: number, pad = 0): number[] {
    const i = this.info!, per = i.chunk * i.n, across = Math.ceil(i.pw / i.chunk), down = Math.ceil(i.ph / i.chunk);
    const [x0, y0] = this.toWorld(0, 0), [x1, y1] = this.toWorld(this.w, this.h);
    const c0 = Math.max(0, Math.floor((x0 - pad) / per) - extra), c1 = Math.min(across - 1, Math.floor((x1 + pad) / per) + extra);
    const r0 = Math.max(0, Math.floor((y0 - pad) / per) - extra), r1 = Math.min(down - 1, Math.floor((y1 + pad) / per) + extra);
    const mx = (x0 + x1) / 2 / per - 0.5, my = (y0 + y1) / 2 / per - 0.5, ids: number[] = [];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) ids.push(r * across + c);
    const d = (id: number) => Math.hypot((id % across) - mx, Math.floor(id / across) - my);
    return ids.sort((a, b) => d(a) - d(b));
  }
  /** What a round of requests asks for: the screen and one chunk all round (so that a drag finds the pieces already there), the middle first. */
  private visibleChunkIds(): number[] { return this.chunkRange(1).slice(0, MAX_CHUNKS_PER_ROUND); }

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
    this.chunks.set(c.id, st); this.dataEpoch++;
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
    } finally { const cur = this.chunks.get(id); if (cur) cur.loadingAtlas = false; this.dataEpoch++; this.requestRender(); }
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

  /** Bitmap pixels per art pixel: a power of two near the device pixels per art pixel, and slow to change (a layer painted again costs a second of work). */
  private lod(): number {
    const want = this.cam.s * this.dpr * 0.72;
    while (this.curLod < 16 && want > this.curLod * 1.15) this.curLod *= 2;
    while (this.curLod > 1 && want <= (this.curLod / 2) / 1.15) this.curLod /= 2;
    return this.curLod;
  }

  /** One piece, as a vector, on a context whose origin is the piece's cell: the drop shadow when it is not at its place, the sprite, the outline. */
  private paintPiece(g: CanvasRenderingContext2D, sp: Sprite, shape: string, lod: number): void {
    const i = this.info!, n = i.n, m = i.margin, win = i.sprite, path = shapePath(shape, n);
    const fine = lod >= 2;                  // small pieces (a few ten pixels) do not show the finest details: they are not painted
    if (!sp.colored) {                      // a soft drop shadow made of two offset fills (a blur filter would cost ten times as much)
      if (fine) { g.fillStyle = "rgba(8,2,14,.26)"; g.save(); g.translate(2, 2.6); g.fill(path); g.restore(); }
      g.fillStyle = fine ? "rgba(8,2,14,.4)" : "rgba(8,2,14,.34)"; g.save(); g.translate(1, 1.4); g.fill(path); g.restore();
    }
    g.save(); g.clip(path);
    g.imageSmoothingEnabled = false;
    const cols = i.chunk, ox = (sp.idx % cols) * win, oy = Math.floor(sp.idx / cols) * win;
    g.drawImage(sp.bm, ox, oy, win, win, -m, -m, win, win);
    g.restore();
    // the outline is a hairline of about a device pixel at the sprite's resolution; a grey piece gets a darker one and a soft highlight inside
    g.lineJoin = "round"; g.lineWidth = (sp.colored ? 1.1 : 1.6) / lod;
    g.strokeStyle = sp.colored ? "rgba(16,5,24,.22)" : "rgba(16,5,24,.8)"; g.stroke(path);
    if (!sp.colored && fine) { g.save(); g.clip(path); g.strokeStyle = "rgba(255,255,255,.16)"; g.lineWidth = 3 / lod; g.translate(1 / lod, 1.5 / lod); g.stroke(path); g.restore(); }
  }

  /**
   * One piece alone, in a bitmap of its own at `lod` (used zoomed right in, and for the piece that is selected or flying).
   * Cutting costs, so a frame only cuts for BUDGET_MS (unless `force`): past that, a copy cut at another resolution is used if there is one,
   * and otherwise nothing is drawn (the overview shows through) and the frame asks for another one.
   */
  private bitmapFor(piece: number, lod: number, force = false): Cut | null {
    const sp = this.sprites.get(piece), shape = this.shapes.get(piece);
    if (!sp || !shape) return null;
    const col = sp.colored ? 1 : 0, key = `${piece}:${col}:${lod}`, hit = this.bitmaps.get(key);
    if (hit) { this.bitmaps.delete(key); this.bitmaps.set(key, hit); return hit; }
    if (!force && performance.now() > this.frameEnd) {
      this.pendingCut = true;
      for (const l of [lod * 2, lod / 2, lod * 4, lod / 4]) { const other = this.bitmaps.get(`${piece}:${col}:${l}`); if (other) return other; }
      return null;
    }
    const i = this.info!, side = Math.ceil((i.sprite + 2 * PAD) * lod);
    const cv = document.createElement("canvas"); cv.width = side; cv.height = side;
    const g = cv.getContext("2d")!;
    g.scale(lod, lod); g.translate(PAD + i.margin, PAD + i.margin);
    this.paintPiece(g, sp, shape, lod);
    const made: Cut = { cv, lod };
    this.bitmaps.set(key, made); this.bitmapBytes += side * side * 4;
    while (this.bitmapBytes > CACHE_BYTES && this.bitmaps.size > 1) { const [k, v] = this.bitmaps.entries().next().value as [string, Cut]; this.bitmaps.delete(k); this.bitmapBytes -= v.cv.width * v.cv.height * 4; }
    return made;
  }

  /* ---------------------------------------------------------------- the layers */

  private layerMargin(): number { return this.info!.margin + PAD; }
  private layerKey(id: number, pass: number): string { return `${id}:${pass}`; }
  private newLayer(id: number, pass: 0 | 1, lod: number): Layer {
    const cells = this.info!.chunk ** 2;
    return { id, pass, lod, cv: null, g: null, bytes: 0, shown: new Int32Array(cells).fill(-1), col: new Uint8Array(cells), count: 0, epoch: 0, dirty: [], di: 0, under: null, used: this.frameNo };
  }
  private freeLayer(L: Layer): void {
    if (L.cv) { L.cv.width = 0; L.cv.height = 0; this.layerBytes -= L.bytes; }
    L.cv = null; L.g = null; L.bytes = 0;
    if (L.under) { this.freeLayer(L.under); L.under = null; }
  }
  private dropLayers(): void { for (const L of this.layers.values()) this.freeLayer(L); this.layers.clear(); this.layerBytes = 0; this.dataEpoch++; }
  private finished(L: Layer): boolean { return L.di >= L.dirty.length; }
  /** What to blit for this layer: the new picture once it is finished, the previous one until then. */
  private shownLayer(L: Layer): Layer { return L.under && !this.finished(L) ? L.under : L; }
  /** A new, blank layer takes the place of this one (another resolution, or most of the cells changed); the old picture stays on screen until the new one is done. */
  private replaceLayer(L: Layer, lod: number): Layer {
    const keep = this.shownLayer(L), F = this.newLayer(L.id, L.pass, lod);
    F.under = keep.count > 0 ? keep : null;
    if (keep !== L) { L.under = null; this.freeLayer(L); }
    else if (L.under) { const u = L.under; L.under = null; this.freeLayer(u); }
    if (keep.count === 0 && keep !== L) this.freeLayer(keep);
    this.layers.set(this.layerKey(L.id, L.pass), F);
    return F;
  }
  /** Which piece (and which look) each cell of this layer should show now; the cells that differ from what is painted are queued. */
  private syncLayer(L: Layer, ch: ChunkState, hidden: Set<number>): void {
    if (L.epoch === this.dataEpoch) return;
    const i = this.info!, k = i.chunk, across = Math.ceil(i.pw / k), col0 = (ch.id % across) * k, row0 = Math.floor(ch.id / across) * k, dirty: number[] = [];
    for (let cell = 0; cell < k * k; cell++) {
      const p = ch.p[cell]!;
      let want = -1, wcol = 0;
      if (p >= 0 && ((ch.l[cell] === 1) === (L.pass === 1)) && !hidden.has((row0 + Math.floor(cell / k)) * i.pw + col0 + (cell % k))) {
        const sp = this.sprites.get(p);
        if (sp && this.shapes.has(p)) { want = p; wcol = sp.colored ? 1 : 0; }
      }
      if (L.shown[cell] !== want || (want >= 0 && L.col[cell] !== wcol)) dirty.push(cell);
    }
    L.epoch = this.dataEpoch; L.dirty = dirty; L.di = 0;
  }
  private paintCell(L: Layer, cell: number): void {
    const piece = L.shown[cell]!, sp = this.sprites.get(piece), shape = this.shapes.get(piece), g = L.g;
    if (!sp || !shape || !g) return;
    const i = this.info!, k = i.chunk, M = this.layerMargin(), lod = L.lod;
    g.save(); g.setTransform(lod, 0, 0, lod, (M + (cell % k) * i.n) * lod, (M + Math.floor(cell / k) * i.n) * lod);
    this.paintPiece(g, sp, shape, lod);
    g.restore();
  }
  /** Paints (or paints again) one cell. A cell that held a piece is cleared together with what lies around it, and the neighbours are painted again over it. */
  private drawCell(L: Layer, ch: ChunkState, cell: number, hidden: Set<number>): void {
    const i = this.info!, k = i.chunk, across = Math.ceil(i.pw / k), n = i.n, M = this.layerMargin(), lod = L.lod;
    const p = ch.p[cell]!;
    let want = -1, wcol = 0;
    if (p >= 0 && ((ch.l[cell] === 1) === (L.pass === 1)) && !hidden.has((Math.floor(ch.id / across) * k + Math.floor(cell / k)) * i.pw + (ch.id % across) * k + (cell % k))) {
      const sp = this.sprites.get(p);
      if (sp && this.shapes.has(p)) { want = p; wcol = sp.colored ? 1 : 0; }
    }
    const before = L.shown[cell]!;
    if (before === want && (want < 0 || L.col[cell] === wcol)) return;
    if (!L.cv) {
      const side = Math.ceil((k * n + 2 * M) * lod), cv = document.createElement("canvas");
      cv.width = side; cv.height = side; L.cv = cv; L.g = cv.getContext("2d"); L.bytes = side * side * 4; this.layerBytes += L.bytes;
    }
    const g = L.g!;
    L.shown[cell] = want; L.col[cell] = wcol;
    L.count += (want >= 0 ? 1 : 0) - (before >= 0 ? 1 : 0);
    if (before < 0) { if (want >= 0) this.paintCell(L, cell); return; }
    const c = cell % k, r = (cell - c) / k, x = c * n * lod, y = r * n * lod, side = (n + 2 * M) * lod;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    g.beginPath(); g.rect(x, y, side, side); g.clip(); g.clearRect(x, y, side, side);
    for (let rr = Math.max(0, r - 2); rr <= Math.min(k - 1, r + 2); rr++) for (let cc = Math.max(0, c - 2); cc <= Math.min(k - 1, c + 2); cc++) {
      const c2 = rr * k + cc;
      if (L.shown[c2]! >= 0) this.paintCell(L, c2);
    }
    g.restore();
  }
  /** Brings the layers of one chunk up to date, as far as the frame's budget allows; false once the budget is spent. */
  private buildChunk(id: number, lod: number, hidden: Set<number>): boolean {
    const ch = this.chunks.get(id);
    if (!ch) return true;
    for (const pass of [0, 1] as const) {
      const key = this.layerKey(id, pass);
      let L = this.layers.get(key);
      if (!L) { L = this.newLayer(id, pass, lod); this.layers.set(key, L); }
      else if (L.lod !== lod) L = this.replaceLayer(L, lod);
      L.used = this.frameNo;
      this.syncLayer(L, ch, hidden);
      if (L.dirty.length - L.di > REPAINT_ALL_ABOVE && L.count > 0) { L = this.replaceLayer(L, lod); L.used = this.frameNo; this.syncLayer(L, ch, hidden); }
      while (!this.finished(L)) {
        if (performance.now() > this.frameEnd) { this.pendingCut = true; return false; }
        this.drawCell(L, ch, L.dirty[L.di++]!, hidden);
      }
      if (L.under) { const u = L.under; L.under = null; this.freeLayer(u); }
    }
    return true;
  }
  private blitLayer(id: number, pass: number): void {
    const L = this.layers.get(this.layerKey(id, pass));
    if (!L) return;
    const src = this.shownLayer(L);
    if (!src.cv || src.count === 0) return;
    const i = this.info!, per = i.chunk * i.n, across = Math.ceil(i.pw / i.chunk), M = this.layerMargin(), s = this.cam.s;
    const [sx, sy] = this.toScreen((id % across) * per - M, Math.floor(id / across) * per - M), side = (per + 2 * M) * s;
    this.ctx.drawImage(src.cv, sx, sy, side, side);
  }
  /** Keeps the layers within the memory budget, dropping the ones that were drawn longest ago. */
  private trimLayers(): void {
    if (this.layerBytes <= CACHE_BYTES) return;
    const old = [...this.layers.entries()].filter(([, L]) => L.used < this.frameNo).sort((x, y) => x[1].used - y[1].used);
    for (const [key, L] of old) { if (this.layerBytes <= CACHE_BYTES * 0.8) break; this.freeLayer(L); this.layers.delete(key); }
  }
  /** The slots whose piece is shown on its own (flying or lifted), so not on a layer. */
  private hiddenSlots(): Set<number> {
    const h = new Set<number>();
    if (this.anim) { h.add(this.anim.a); h.add(this.anim.b); }
    if (this.selected !== null) h.add(this.selected);
    const key = [...h].join(",");
    if (key !== this.hiddenKey) { this.hiddenKey = key; this.dataEpoch++; }
    return h;
  }

  private drawPiece(piece: number, ax: number, ay: number, lod: number, o: { scale?: number; alpha?: number; force?: boolean } = {}): boolean {
    const cut = this.bitmapFor(piece, lod, o.force);
    if (!cut) return false;
    const bm = cut.cv, i = this.info!, s = this.cam.s, k = (o.scale ?? 1), off = i.margin + PAD, side = bm.width / cut.lod;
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
      const hidden = this.hiddenSlots();
      // the budget counts script time only: if frames follow each other slowly anyway (a weak machine), the next ones cut less
      const gap = this.continued ? now - this.lastFrameAt : 0;
      this.frameEnd = now + (gap > 45 ? 3 : gap > 28 ? 5.5 : BUDGET_MS); this.pendingCut = false; this.frameNo++;
      g.imageSmoothingEnabled = true;
      if (lod <= LAYER_MAX_LOD) {
        // the layers: brought up to date within the budget (the screen first, the middle first, then one chunk all round), then a few dozen blits
        const view = this.chunkRange(0, this.layerMargin());
        const around = gap > 28 ? [] : this.chunkRange(1, this.layerMargin()).filter((id) => !view.includes(id));   // the ring only when frames are keeping up
        for (const id of [...view, ...around]) if (!this.buildChunk(id, lod, hidden)) break;
        for (const pass of [0, 1]) for (const id of view) this.blitLayer(id, pass);
        this.trimLayers();
      } else {
        // zoomed right in: a few hundred pieces at most, each in a bitmap of its own; the loose ones first, the placed ones (which cover the seams) after.
        // A piece that cannot be cut within this frame's budget is left to the overview below, and the next frame takes it.
        const placed: number[] = [];
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
          const slot = r * i.pw + c;
          if (hidden.has(slot)) continue;
          const piece = this.pieceAt(slot);
          if (piece < 0) continue;
          if (this.lockedAt(slot)) { placed.push(slot); continue; }
          this.drawPiece(piece, c * n, r * n, lod);
        }
        for (const slot of placed) this.drawPiece(this.pieceAt(slot), (slot % i.pw) * n, Math.floor(slot / i.pw) * n, lod);
      }
      if (this.pendingCut) moving = true;
      this.continued = moving; this.lastFrameAt = now;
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
        this.drawPiece(a.pb, bx + (ax - bx) * e, by + (ay - by) * e, lod, { scale: lift, force: true });   // the piece now in slot a came from slot b
        this.drawPiece(a.pa, ax + (bx - ax) * e, ay + (by - ay) * e, lod, { scale: lift, force: true });
        if (t >= 1) this.anim = null; else moving = true;
      }
      // the selected piece: lifted, with a gold ring
      if (this.selected !== null) {
        const sel = this.selected, piece = this.pieceAt(sel);
        if (piece >= 0) {
          const bob = 1.05 + 0.015 * Math.sin(now / 220);
          this.drawPiece(piece, (sel % i.pw) * n, Math.floor(sel / i.pw) * n, lod, { scale: bob, force: true });
          this.ring(sel, { color: GOLD, width: 3, glow: "rgba(214,171,114,.85)" });
          moving = true;
        }
      } else if (this.hover !== null && !this.lockedAt(this.hover) && this.pieceAt(this.hover) >= 0) this.ring(this.hover, { color: "rgba(241,232,223,.85)", width: 2, dash: [6, 4] });
      if (this.selected !== null && this.hover !== null && this.hover !== this.selected && !this.lockedAt(this.hover)) this.ring(this.hover, { color: CYAN, width: 3, glow: "rgba(85,199,209,.7)" });
    }
    if (!this.piecesMode) this.continued = false;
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
        if (this.drag.moved > 6) { this.cam.x = this.drag.cx - dx / this.cam.s; this.cam.y = this.drag.cy - dy / this.cam.s; this.clampCamera(); this.requestRender(); this.scheduleTick(); }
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
    ch.p[idx] = piece; ch.l[idx] = locked ? 1 : ch.l[idx]!; ch.v = version; this.dataEpoch++;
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
    this.chunks.clear(); this.sprites.clear(); this.shapes.clear(); this.bitmaps.clear(); this.bitmapBytes = 0; this.dropLayers();
    this.overview?.close(); this.overview = null; this.overviewAt = 0;
    void this.loadOverview(); void this.tick(true);
    this.emit(); this.requestRender();
  }
  /** After a sign-in or any change of the account. */
  async refreshMe(): Promise<void> { try { this.me = await this.getJson<Me>("/api/puzzle/me"); this.emit(); } catch { /* keep the old one */ } }

  /** Tells the page what changed, at most once per screen refresh (a drag or a pinch moves the camera far more often than the page can use). */
  private emit(): void {
    if (this.destroyed || this.emitQueued) return;
    this.emitQueued = true;
    requestAnimationFrame(() => { this.emitQueued = false; this.emitNow(); });
  }
  private emitNow(): void {
    if (this.destroyed) return;
    this.onUi({ info: this.info, me: this.me, selected: this.selected, piecesMode: this.piecesMode, busy: this.busy, toast: this.toast, failed: this.failed, scale: this.cam.s, preview: this.preview });
  }
}
