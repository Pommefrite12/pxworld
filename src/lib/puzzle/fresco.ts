import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { HttpError } from "@/lib/http/errors";
import type { Board } from "./config";
import { OVERHANG } from "./shape";

/**
 * The puzzle's picture (assets/puzzle/fresco.png, drawn by scripts/puzzle/make-fresco.mjs) and what the server makes of it: the sprites of a chunk and the
 * overview of the world. The picture is the ANSWER of the puzzle, so it lives outside `public/`, is read by the server only, and what leaves is only
 *   - a piece shown in grey (the colour of a piece is given only when the database says it is at its place),
 *   - the colour of the pieces that are at their place.
 * The prototype keeps the whole picture in memory (1584 × 1472 px: 7 MB). A world of 100 million pieces cannot: see docs/PUZZLE/CONCEPTION.md (tiles).
 */
export interface FrescoMeta { pw: number; ph: number; n: number; width: number; height: number; places: { id: string; x: number; y: number }[] }
export interface Fresco { meta: FrescoMeta; rgb: Buffer }

const g = globalThis as unknown as { __pxFresco?: Promise<Fresco> };
async function load(): Promise<Fresco> {
  const dir = path.join(process.cwd(), "assets", "puzzle");
  const meta = JSON.parse(await fs.readFile(path.join(dir, "fresco.json"), "utf8")) as FrescoMeta;
  const { data, info } = await sharp(path.join(dir, "fresco.png")).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== 3 || info.width !== meta.width || info.height !== meta.height) throw new Error("assets/puzzle/fresco.png does not match fresco.json");
  return { meta, rgb: data };
}
/** Only the description of the picture (cheap: no pixels are read). */
export async function getFrescoMeta(): Promise<FrescoMeta> {
  return JSON.parse(await fs.readFile(path.join(process.cwd(), "assets", "puzzle", "fresco.json"), "utf8")) as FrescoMeta;
}
export function getFresco(): Promise<Fresco> {
  return (g.__pxFresco ??= load().catch((e) => { g.__pxFresco = undefined; throw e; }));
}

/** The picture must be the one the database numbers its places for. */
export function assertFrescoMatches(f: Fresco, s: { pw: number; ph: number; n: number }): void {
  if (f.meta.pw !== s.pw || f.meta.ph !== s.ph || f.meta.n !== s.n) {
    console.error(`puzzle: the picture is ${f.meta.pw}x${f.meta.ph} pieces of ${f.meta.n} px but the settings say ${s.pw}x${s.ph} of ${s.n} px`);
    throw new HttpError(503, "puzzle_not_ready");
  }
}

/** The same grey as the design: luminance, a little lifted. */
const grey = (r: number, gr: number, b: number): number => Math.min(255, Math.round(Math.round(0.299 * r + 0.587 * gr + 0.114 * b) * 0.92 + 22));

/** Margin around a piece's square that the sprite keeps for the tabs (the knobs stick out of the square by up to OVERHANG of its side). */
export const spriteMargin = (n: number): number => Math.ceil(OVERHANG * n);
export const spriteSize = (n: number): number => n + 2 * spriteMargin(n);

export interface ChunkData { id: number; version: number; pieces: Uint32Array; locked: Uint8Array }
export const OFF_GRID = 0xffffffff;

/**
 * The sprites of a chunk in one image (lossless WebP): `chunk × chunk` windows of `spriteSize × spriteSize` px in storage order. Window i is the part of the
 * picture around the HOME of the piece lying in slot i: its square plus the margin where its tabs stick out. Grey, unless the piece is at its place.
 * The browser cuts each window with the piece's own outline (vector, so it stays smooth at any zoom).
 */
export async function renderAtlas(f: Fresco, board: Board, chunk: ChunkData): Promise<Buffer> {
  const { pw, n, chunk: cs } = board.params, m = spriteMargin(n), win = n + 2 * m, side = cs * win, { width: W, height: H } = f.meta;
  const out = Buffer.alloc(side * side * 4); // transparent
  for (let i = 0; i < cs * cs; i++) {
    const piece = chunk.pieces[i]!;
    if (piece === OFF_GRID) continue;
    const home = board.homeOf(piece), x0 = (home % pw) * n - m, y0 = Math.floor(home / pw) * n - m, color = chunk.locked[i] === 1;
    const ox = (i % cs) * win, oy = Math.floor(i / cs) * win;
    for (let y = 0; y < win; y++) {
      const sy = y0 + y;
      if (sy < 0 || sy >= H) continue;
      for (let x = 0; x < win; x++) {
        const sx = x0 + x;
        if (sx < 0 || sx >= W) continue;
        const s = (sy * W + sx) * 3, o = ((oy + y) * side + ox + x) * 4;
        if (color) { out[o] = f.rgb[s]!; out[o + 1] = f.rgb[s + 1]!; out[o + 2] = f.rgb[s + 2]!; }
        else { const v = grey(f.rgb[s]!, f.rgb[s + 1]!, f.rgb[s + 2]!); out[o] = out[o + 1] = out[o + 2] = v; }
        out[o + 3] = 255;
      }
    }
  }
  return sharp(out, { raw: { width: side, height: side, channels: 4 } }).webp({ lossless: true, effort: 3 }).toBuffer();
}

/** The whole world in one small image (lossy WebP: it is only a map): each piece is a block of `OVERVIEW_BLOCK` px (the average of its square: grey, or colour if it is at its place). */
export const OVERVIEW_BLOCK = 4;
export async function renderOverview(f: Fresco, board: Board, chunks: ChunkData[]): Promise<Buffer> {
  const { pw, ph, n, chunk: cs } = board.params, b = OVERVIEW_BLOCK, k = n / b, W = f.meta.width;
  if (!Number.isInteger(k)) throw new Error("the piece size must be a multiple of the overview block");
  const width = pw * b, height = ph * b, out = Buffer.alloc(width * height * 3);
  const across = Math.ceil(pw / cs);
  for (const ch of chunks) {
    const cc = ch.id % across, cr = Math.floor(ch.id / across);
    for (let i = 0; i < cs * cs; i++) {
      const piece = ch.pieces[i]!;
      if (piece === OFF_GRID) continue;
      const col = cc * cs + (i % cs), row = cr * cs + Math.floor(i / cs), home = board.homeOf(piece), hx = (home % pw) * n, hy = Math.floor(home / pw) * n, color = ch.locked[i] === 1;
      for (let by = 0; by < b; by++) for (let bx = 0; bx < b; bx++) {
        let r = 0, gr = 0, bl = 0;
        for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) { const s = ((hy + by * k + y) * W + hx + bx * k + x) * 3; r += f.rgb[s]!; gr += f.rgb[s + 1]!; bl += f.rgb[s + 2]!; }
        const q = k * k, o = ((row * b + by) * width + col * b + bx) * 3;
        r = Math.round(r / q); gr = Math.round(gr / q); bl = Math.round(bl / q);
        if (color) { out[o] = r; out[o + 1] = gr; out[o + 2] = bl; } else { out[o] = out[o + 1] = out[o + 2] = grey(r, gr, bl); }
      }
    }
  }
  return sharp(out, { raw: { width, height, channels: 3 } }).webp({ quality: 82, effort: 3 }).toBuffer();
}
