#!/usr/bin/env node
/* Draws the puzzle's picture (the "fresco") and writes it, with its description, to assets/puzzle/.
 *
 *   node scripts/puzzle/make-fresco.mjs [--k 2.8] [--n 16]
 *
 * The prototype's world is the illustrated map of western Europe (real coasts from the site's geographic data, relief, rivers, fields, forests, towns,
 * famous landmarks at their real coordinates), drawn at `k` grid pixels per art pixel and cut into pieces of n × n art pixels. The picture is SERVER-ONLY
 * (never put under public/): it is the answer of the puzzle. Also prints the analysis of the pieces (uniform or look-alike ones are weak: see below).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { P, lum, pieceStats } from "./lib/core.mjs";
import { paintEurope } from "./lib/europe.mjs";
import { GRID, latAtY, merc, rasterLand, toXY } from "./lib/mask.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? [...a, [v.slice(2), all[i + 1]]] : a), []));
const k = Number(args.k ?? 2.8), n = Number(args.n ?? 16);
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../assets/puzzle");

// the window: from lon -12 / lat 60, as wide and as tall as whole pieces allow
const lon0 = -12, lonSpan = 40, lat1 = 60;
const wGrid = (lonSpan / 360) * GRID.w;
const pw = Math.floor(wGrid / k / n);
const lon1 = lon0 + ((pw * n * k) / GRID.w) * 360;
const yTop = toXY(lon0, lat1).y, yBottom34 = toXY(lon0, 34).y;
const ph = Math.floor((yBottom34 - yTop) / k / n);
const lat0 = latAtY(yTop + ph * n * k);

const t0 = Date.now();
const M = rasterLand({ lon0, lon1, lat0, lat1, k });
const art = paintEurope(M);
const W = pw * n, H = ph * n;
if (art.W < W || art.H < H) throw new Error(`the picture is smaller than the grid: ${art.W}x${art.H} < ${W}x${H}`);

// pixels: the palette letter of each art pixel → RGB (cropped to whole pieces)
const rgb = {};
for (const c of Object.keys(P)) rgb[c] = [parseInt(P[c].slice(1, 3), 16), parseInt(P[c].slice(3, 5), 16), parseInt(P[c].slice(5, 7), 16)];
const raw = Buffer.alloc(W * H * 3);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const c = rgb[art.g[y * art.W + x]] ?? [255, 0, 255];
  raw.set(c, (y * W + x) * 3);
}
const png = await sharp(raw, { raw: { width: W, height: H, channels: 3 } }).png({ palette: true, colours: 64, compressionLevel: 9 }).toBuffer();
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "fresco.png"), png);
// the landmarks, for the "go to" menu of the screen: where each stands in the picture (art px). Geography is public knowledge, so naming a place leaks nothing.
const PLACES = { Paris: "paris", Londres: "london", Rome: "rome", Barcelone: "barcelona", Berlin: "berlin", "Athènes": "athens" };
const places = Object.entries(art.pos).filter(([name]) => PLACES[name]).map(([name, [x, y]]) => ({ id: PLACES[name], x: Math.round(x), y: Math.round(y) }));
const meta = { pw, ph, n, width: W, height: H, k, places, window: { lon0, lon1: +lon1.toFixed(4), lat0: +lat0.toFixed(4), lat1 }, generator: "europe-v1", sha256: crypto.createHash("sha256").update(png).digest("hex") };
fs.writeFileSync(path.join(OUT, "fresco.json"), JSON.stringify(meta, null, 2) + "\n");

// the analysis of the pieces: a piece that is flat (a single colour, or barely any contrast) or that has a twin is hard to place and dull to hold
const stats = [], seen = new Map();
let uniform = 0, flat = 0, twins = 0;
const sdSorted = [];
const view = { W, g: art.g.length === W * H ? art.g : Array.from({ length: W * H }, (_, i) => art.g[Math.floor(i / W) * art.W + (i % W)]) };
for (let r = 0; r < ph; r++) for (let c = 0; c < pw; c++) {
  const s = pieceStats(view, c, r, n);
  if (s.colors === 1) uniform++; else if (s.sd < 6 && s.edges < 6) flat++;
  if (seen.has(s.key)) twins++; else seen.set(s.key, 1);
  sdSorted.push(s.sd);
  stats.push(s);
}
sdSorted.sort((a, b) => a - b);
console.log(`fresco ${W}x${H} px = ${pw} x ${ph} = ${pw * ph} pieces of ${n} px  (k=${k}, window lon ${lon0}…${lon1.toFixed(2)}, lat ${lat0.toFixed(2)}…${lat1})  ${((Date.now() - t0) / 1000).toFixed(1)} s`);
console.log(`PNG ${(png.length / 1024).toFixed(0)} KB  sha256 ${meta.sha256.slice(0, 12)}…`);
console.log(`weak pieces: ${uniform} uniform (one colour), ${flat} flat (little contrast, no edges), ${twins} identical to another  — of ${pw * ph}`);
console.log(`contrast (luminance std-dev) of the pieces: median ${sdSorted[sdSorted.length >> 1].toFixed(1)}, 5th percentile ${sdSorted[Math.floor(sdSorted.length * 0.05)].toFixed(1)}, lowest ${sdSorted[0].toFixed(1)}`);
void lum; void merc;
