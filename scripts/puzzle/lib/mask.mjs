/* The land of a window of the world, rasterised at the size of one art pixel, from the geographic data the map already ships with
   (public/data/geo: Natural Earth, cut in cells, in the map's own grid of 40 000 × 25 000 pixels). */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const GEO = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../public/data/geo");
export const GRID = { w: 40000, h: 25000, lonMin: -168.5, latMin: -56.7, latMax: 83.8 };
const RAD = Math.PI / 180;
export const merc = (lat) => Math.asinh(Math.tan(Math.max(-85.05, Math.min(85.05, lat)) * RAD));
const RY = GRID.h / (merc(GRID.latMax) - merc(GRID.latMin));
/** Grid pixels of a longitude and latitude (Mercator, as the map). */
export const toXY = (lon, lat) => ({ x: ((lon - GRID.lonMin) / 360) * GRID.w, y: (merc(GRID.latMax) - merc(lat)) * RY });
/** The inverse of the vertical part: the latitude whose grid row is y. */
export const latAtY = (y) => Math.atan(Math.sinh(merc(GRID.latMax) - y / RY)) / RAD;

function decodeDelta(flat, q) {
  const n = flat.length >> 1, pts = new Float64Array(n * 2);
  let x = 0, y = 0;
  for (let i = 0; i < n; i++) { if (i === 0) { x = flat[0]; y = flat[1]; } else { x += flat[2 * i]; y += flat[2 * i + 1]; } pts[2 * i] = x / q; pts[2 * i + 1] = y / q; }
  return pts;
}

/** Land (1) and sea (0) of the window lon0…lon1, lat0…lat1, at k grid pixels per art pixel. */
export function rasterLand({ lon0, lon1, lat0, lat1, k }) {
  const idx = JSON.parse(fs.readFileSync(path.join(GEO, "index.json"), "utf8")), q = idx.q, CELL = idx.cell;
  const a = toXY(lon0, lat1), b = toXY(lon1, lat0), x0 = a.x, y0 = a.y;
  const w = Math.ceil((b.x - a.x) / k), h = Math.ceil((b.y - a.y) / k);
  const rings = [];
  for (let cy = Math.floor(y0 / CELL); cy <= Math.floor((y0 + h * k) / CELL); cy++) for (let cx = Math.floor(x0 / CELL); cx <= Math.floor((x0 + w * k) / CELL); cx++) {
    const f = path.join(GEO, `g-${cx}-${cy}.json`);
    if (!fs.existsSync(f)) continue;
    for (const r of JSON.parse(fs.readFileSync(f, "utf8")).land || []) rings.push(decodeDelta(r, q));
  }
  const mask = new Uint8Array(w * h), rows = Array.from({ length: h }, () => []);
  for (const ring of rings) {
    const n = ring.length >> 1;
    for (let i = 0; i < n; i++) {
      const j = i + 1 === n ? 0 : i + 1;
      let ax = ring[2 * i], ay = ring[2 * i + 1], bx = ring[2 * j], by = ring[2 * j + 1];
      if (ay === by) continue;
      if (ay > by) [ax, ay, bx, by] = [bx, by, ax, ay];
      let r0 = Math.ceil((ay - y0) / k - 0.5), r1 = Math.ceil((by - y0) / k - 0.5) - 1;
      if (r0 < 0) r0 = 0;
      if (r1 > h - 1) r1 = h - 1;
      if (r0 > r1) continue;
      const slope = (bx - ax) / (by - ay);
      for (let r = r0; r <= r1; r++) rows[r].push(ax + (y0 + (r + 0.5) * k - ay) * slope);
    }
  }
  for (let r = 0; r < h; r++) {
    const xs = rows[r].sort((p, s) => p - s);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const c0 = Math.max(0, Math.ceil((xs[i] - x0) / k - 0.5)), c1 = Math.min(w, Math.ceil((xs[i + 1] - x0) / k - 0.5));
      for (let c = c0; c < c1; c++) mask[r * w + c] = 1;
    }
  }
  return { w, h, k, lon0, lon1, lat0, lat1, mask };
}
