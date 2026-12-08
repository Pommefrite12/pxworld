/* The illustrated map of western Europe: the REAL coasts (the site's own geographic data), sea, relief, rivers, fields, forests, towns and the famous
   landmarks placed at their real coordinates. Drawn by code, deterministic (same mask, same picture). `M` is the land mask of the window:
   { w, h, k, lon0, lon1, lat0, lat1, mask } with `k` map-grid pixels per art pixel (see mask.mjs). Returns { W, H, g, seed, pos }, `g` being one
   palette letter per art pixel (see core.mjs). */
import * as F from "./core.mjs";
import { L as LANDMARKS } from "./landmarks.mjs";

export function paintEurope(M) {
  const LM = { L: LANDMARKS };
    const W = M.w, H = M.h, K = M.k, G = 40000, GH = 25000, LON_MIN = -168.5, LAT_MIN = -56.7, LAT_MAX = 83.8, RAD = Math.PI / 180;
  const merc = (lat) => Math.asinh(Math.tan(lat * RAD)), RY = GH / (merc(LAT_MAX) - merc(LAT_MIN));
  const X0 = ((M.lon0 - LON_MIN) / 360) * G, Y0 = (merc(LAT_MAX) - merc(M.lat1)) * RY;
  const ll = (lon, lat) => [(((lon - LON_MIN) / 360) * G - X0) / K, ((merc(LAT_MAX) - merc(lat)) * RY - Y0) / K];
  const land = M.mask;
  const seed = 5, R = F.rng(seed), fbm = F.fbm, h2 = F.hash2;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const BAY = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], bay = (x, y) => (BAY[y & 3][x & 3] + 0.5) / 16;

  // distance à l'autre milieu (chamfer 3-4), en pixels
  function dist(target) { const INF = 1e6, d = new Int32Array(W * H).fill(INF); for (let i = 0; i < W * H; i++) if (land[i] === target) d[i] = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let v = d[i]; if (x > 0) v = Math.min(v, d[i - 1] + 3); if (y > 0) { v = Math.min(v, d[i - W] + 3); if (x > 0) v = Math.min(v, d[i - W - 1] + 4); if (x < W - 1) v = Math.min(v, d[i - W + 1] + 4); } d[i] = v; }
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; let v = d[i]; if (x < W - 1) v = Math.min(v, d[i + 1] + 3); if (y < H - 1) { v = Math.min(v, d[i + W] + 3); if (x < W - 1) v = Math.min(v, d[i + W + 1] + 4); if (x > 0) v = Math.min(v, d[i + W - 1] + 4); } d[i] = v; }
    return d; }
  const dSea = dist(1), dLand = dist(0); // dSea : pour chaque pixel d'eau, distance à la terre ; dLand : pour chaque pixel de terre, distance à l'eau

  // dorsales (lon, lat) : Alpes, Pyrénées, Apennins, Carpates, Highlands, Massif central, Balkans, Sierra
  const RIDGES = [
    { pts: [[5.9, 44.2], [7.0, 45.3], [8.5, 46.0], [10.2, 46.5], [12.2, 46.7], [14.2, 46.5], [16.5, 47.4]], w: 1.7, h: 1.0 },
    { pts: [[-1.8, 43.1], [-0.2, 42.7], [1.5, 42.6], [3.1, 42.45]], w: 1.4, h: 0.9 },
    { pts: [[7.5, 44.1], [10.2, 44.3], [11.9, 43.5], [13.5, 42.3], [15.5, 40.8], [16.2, 39.3]], w: 1.2, h: 0.55 },
    { pts: [[17.5, 49.2], [19.7, 49.2], [22.5, 48.4], [24.5, 47.2], [25.8, 45.7]], w: 1.4, h: 0.62 },
    { pts: [[-6.2, 57.4], [-4.8, 56.9], [-3.8, 56.2]], w: 1.2, h: 0.6 },
    { pts: [[2.6, 45.9], [3.3, 45.0], [3.4, 44.3]], w: 1.2, h: 0.4 },
    { pts: [[18.0, 43.2], [20.0, 42.3], [21.6, 41.0], [22.0, 39.5], [22.5, 38.5]], w: 1.6, h: 0.65 },
    { pts: [[-5.5, 37.0], [-3.2, 37.0], [-2.0, 37.4]], w: 1.1, h: 0.55 },
    { pts: [[-5.0, 40.9], [-3.8, 40.9], [-2.5, 41.1]], w: 1.2, h: 0.45 },
    { pts: [[7.0, 62.0], [8.5, 60.9]], w: 1, h: 0.4 },
  ].map((r) => ({ ...r, p: r.pts.map(([a, b]) => ll(a, b)) }));
  function elev(x, y) { let e = 0; for (const r of RIDGES) for (let i = 0; i < r.p.length - 1; i++) { const [ax, ay] = r.p[i], [bx, by] = r.p[i + 1], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy; let t = ((x - ax) * dx + (y - ay) * dy) / L2; t = clamp(t); const px = ax + dx * t, py = ay + dy * t, d = Math.hypot(x - px, y - py), wpx = r.w * 111 / K * 1.0 * 1.0; e = Math.max(e, r.h * Math.exp(-(d * d) / (2 * (wpx * 0.28) ** 2)) * (0.78 + 0.5 * fbm(x / 6, y / 6, seed + 3, 3))); }
    return e + (fbm(x / 40, y / 40, seed + 4, 3) - 0.5) * 0.12; }

  const g = new Array(W * H).fill("e");
  const put = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < W && y < H) g[y * W + x] = c; };
  const get = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? null : g[Math.round(y) * W + Math.round(x)]);
  const OC = ["e", "d", "c", "b", "a"];
  const dark = F.dark, light = F.light;

  /* ---------- fond : mer et terre ---------- */
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, nz = fbm(x / 13, y / 13, seed + 5), bz = bay(x, y);
    if (!land[i]) {
      const d = dSea[i] / 3;
      let depth = clamp(Math.min(d, 55) / 110 + (nz - 0.5) * 0.24, 0, 0.72), lvl = clamp(Math.floor(depth * 5 + (bz - 0.5) * 0.95), 0, 4), c = OC[lvl];
      const sw = Math.sin(x * 0.42 + y * 0.95 + fbm(x / 14, y / 14, seed + 9) * 7); if (sw > 0.84 && lvl < 4) c = light(c); else if (sw < -0.88 && lvl > 0) c = dark(c);
      const sw2 = Math.sin(x * 0.17 - y * 0.6 + fbm(x / 20, y / 20, seed + 15) * 9); if (sw2 > 0.93 && lvl >= 1) c = light(c);
      if (d < 1.4) c = "f"; else if (d < 2.6 && bz < 0.55) c = "f"; else if (d < 7 && lvl > 1) c = "d";
      g[i] = c; continue;
    }
    const lat = M.lat1 - (y / H) * (M.lat1 - M.lat0), lon = M.lon0 + (x / W) * (M.lon1 - M.lon0), di = dLand[i] / 3;
    if (di < 3 + nz * 3) { g[i] = di < 1.5 ? "j" : di < 3 ? "i" : "h"; continue; }
    const e = elev(x, y), e2 = elev(x + 1.4, y + 1.4), slope = e - e2;
    const dry = clamp((44.6 - lat) / 8) * 0.62 + (lon < -1 && lat < 42 && lat > 37.5 ? 0.18 : 0) + (lon > 22 && lat < 41 ? 0.1 : 0);
    const north = clamp((lat - 52) / 7);
    const gn = fbm(x / 8, y / 8, seed + 21);
    let c;
    if (e > 0.28) { const s = slope * 9 + (bz - 0.5) * 0.7; const snow = e > 0.86 - (lat > 55 ? 0.1 : 0);
      c = snow ? (s > 0.1 ? "w" : s > -0.35 ? "v" : "u") : (s > 0.6 ? "v" : s > 0.0 ? "u" : s > -0.5 ? "t" : "s"); if (!snow && e < 0.42 && bz < 0.5) c = (gn > 0.5 ? "m" : "l"); }
    else if (e > 0.14) { c = bz < 0.6 ? (slope > 0 ? "m" : "l") : (dry > 0.5 ? "h" : "n"); }
    else {
      const mix = dry + (gn - 0.5) * 0.5 + (bz - 0.5) * 0.4;
      if (mix > 0.62) c = gn > 0.55 ? "i" : "h"; else if (mix > 0.38) c = bz < 0.5 ? (gn > 0.5 ? "o" : "n") : (gn > 0.55 ? "i" : "o"); else c = gn > 0.62 ? "o" : gn > 0.38 ? "n" : "m";
      if (north > 0.2 && bz < north * 0.9) c = gn > 0.5 ? "m" : "l";
    }
    g[i] = c;
  }
  /* ---------- fleuves ---------- */
  const RIV = [
    [[4.8, 47.9], [3.3, 48.4], [2.35, 48.85], [1.2, 49.3], [0.2, 49.45]], [[4.0, 45.4], [3.0, 46.5], [2.0, 47.5], [0.7, 47.3], [-1.0, 47.25], [-2.2, 47.28]],
    [[6.0, 46.2], [5.0, 45.7], [4.85, 44.9], [4.7, 43.9], [4.7, 43.4]], [[0.9, 42.8], [1.4, 43.6], [0.7, 44.5], [-0.5, 44.9], [-1.0, 45.4]],
    [[9.5, 47.4], [8.2, 47.6], [7.6, 47.6], [7.7, 48.6], [8.4, 49.7], [7.5, 50.4], [6.9, 51.4], [6.0, 51.9], [4.1, 52.0]],
    [[8.5, 48.0], [10.5, 48.4], [13.0, 48.5], [16.4, 48.2], [19.0, 47.5], [21.5, 45.0], [24, 43.7], [27, 44.1]],
    [[-1.9, 51.7], [-0.9, 51.5], [0.3, 51.45], [0.9, 51.5]], [[14.4, 50.7], [13.3, 51.5], [12.0, 52.1], [10.5, 53.3], [9.5, 53.7]],
    [[7.2, 44.7], [9.0, 45.1], [11.5, 44.95], [12.3, 44.95]], [[-4.0, 43.0], [-2.5, 42.5], [-0.8, 41.7], [0.8, 41.0]], [[-2.0, 40.5], [-4.0, 39.9], [-6.5, 39.5], [-8.3, 39.1], [-9.3, 38.7]],
  ];
  const catmull = (pts, n = 14) => { const out = []; for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)]; for (let t = 0; t < 1; t += 1 / n) { const t2 = t * t, t3 = t2 * t; out.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3))); } } return out; };
  RIV.forEach((r, ri) => { const pts = catmull(r.map(([a, b]) => ll(a, b)), 40); pts.forEach(([x, y], k) => { const w = 1.5 + (k / pts.length) * 1.6; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const d = Math.hypot(dx, dy); const px = Math.round(x + dx + (fbm(k * 0.2, ri, seed) - 0.5) * 2), py = Math.round(y + dy); const gi = get(px, py); if (!gi || !land[py * W + px]) continue; if (d <= w) put(px, py, d > w - 0.9 ? "e" : (k % 5 === 0 ? "f" : "d")); else if (d <= w + 1.0) put(px, py, "r"); } }); });

  /* ---------- champs cultivés ---------- */
  const farm = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!land[i] || dLand[i] / 3 < 8) continue; const lat = M.lat1 - (y / H) * (M.lat1 - M.lat0); if (lat > 56 || elev(x, y) > 0.2) continue;
    const f = fbm(x / 34, y / 34, seed + 61); if (f > 0.55) { farm[i] = 1; const row = (y >> 1) % 4, kind = fbm(x / 70, y / 70, seed + 62); const cur = get(x, y); if (!cur || "gjihrqe".includes(cur)) continue;
      g[i] = kind > 0.55 ? (row < 2 ? "A" : "i") : kind > 0.3 ? (row % 2 ? "n" : "o") : (row % 2 ? "r" : "h"); } }
  /* ---------- sprites ---------- */
  const occ = new Uint8Array(W * H), sprites = [];
  const free = (x, y, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const px = Math.round(x + dx), py = Math.round(y + dy); if (px < 0 || py < 0 || px >= W || py >= H || occ[py * W + px] || !land[py * W + px]) return false; } return true; };
  const claim = (x, y, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const px = Math.round(x + dx), py = Math.round(y + dy); if (px >= 0 && py >= 0 && px < W && py < H) occ[py * W + px] = 1; } };
  const SH = (x, y) => { const c = get(x, y); if (c) put(x, y, dark(c)); };
  function tree(x, y, r, pine) { sprites.push({ y: y + r, draw() { for (let dy = 0; dy < r; dy++) for (let dx = -r; dx <= r; dx++) if ((dx * dx) / (r * r) + (dy * dy) / ((r * 0.5) ** 2) <= 1) SH(x + 2 + dx, y + r - 1 + dy * 0.5);
    put(x, y + r - 1, "q"); put(x, y + r, "p");
    const cells = [];
    if (pine) { for (let ty = 0; ty < r * 2 + 2; ty++) { const half = Math.round(0.4 + (ty / (r * 2 + 2)) * (r - 0.6)); for (let dx = -half; dx <= half; dx++) cells.push([dx, ty - r * 2 + r, -dx / (half + 1) * 0.7 - 0.2 + (h2(dx + x, ty + y, 3) - 0.5) * 0.4]); } }
    else { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const lump = (fbm((x + dx) / 2.2, (y + dy) / 2.2, seed + 13, 2) - 0.5) * 0.55, d = Math.hypot(dx / r, dy / (r * 0.9)) + lump; if (d < 1) cells.push([dx, dy - 1, -dx / r * 0.55 - dy / r * 0.75 + (h2(x + dx, y + dy, 4) - 0.5) * 0.5]); } }
    const set = new Set(cells.map((c) => c[0] + "," + c[1]));
    for (const [dx, dy, lit] of cells) { const edge = !set.has(dx + 1 + "," + dy) || !set.has(dx - 1 + "," + dy) || !set.has(dx + "," + (dy + 1)) || !set.has(dx + "," + (dy - 1)); put(x + dx, y + dy, edge ? "k" : lit > 0.45 ? "o" : lit > 0 ? "n" : lit > -0.45 ? "m" : "l"); } } }); }
  function house(x, y, w = 9, h = 10, roof = ["z", "y", "x"], wall = ["B", "C"]) { sprites.push({ y: y + 2, draw() { for (let i = 1; i < w + 3; i++) SH(x + i, y + 1); const rh = Math.round(h * 0.45);
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) { const px = x + dx, py = y - h + dy; if (dy < rh) { const inset = Math.max(0, rh - 1 - dy); if (dx < inset || dx > w - 1 - inset) continue; put(px, py, dx === 0 || dx === w - 1 || dy === 0 ? roof[2] : dy < rh / 2 ? roof[0] : roof[1]); } else put(px, py, dx === 0 || dx === w - 1 || dy === h - 1 ? "p" : dx < w / 2 ? wall[0] : wall[1]); }
    put(x + 2, y - 4, "d"); put(x + w - 3, y - 4, "d"); put(x + (w >> 1), y - 2, "q"); } }); }
  const blit = (name, ax, ay, scale = 1) => { const s = LM.L[name](); sprites.push({ y: ay + 1000, draw() { const ox = Math.round(ax - s.w / 2), oy = Math.round(ay - s.h); for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) { const c = s.g[j * s.w + i]; if (c !== ".") put(ox + i, oy + j, c); } } }); claim(ax, ay - s.h / 2, Math.ceil(s.w / 2)); return s; };

  const lonlatOK = (lon, lat) => ll(lon, lat);
  // villes : amas de maisons
  const CITIES = [["Paris", 2.35, 48.86, 14], ["Londres", -0.12, 51.5, 14], ["Rome", 12.5, 41.9, 11], ["Madrid", -3.7, 40.4, 10], ["Berlin", 13.4, 52.5, 11], ["Barcelone", 2.17, 41.4, 10], ["Lisbonne", -9.14, 38.72, 8], ["Amsterdam", 4.9, 52.37, 8], ["Bruxelles", 4.35, 50.85, 7], ["Vienne", 16.37, 48.2, 9], ["Prague", 14.42, 50.08, 8], ["Budapest", 19.04, 47.5, 8], ["Varsovie", 21.0, 52.23, 8], ["Munich", 11.58, 48.14, 7], ["Milan", 9.19, 45.46, 8], ["Marseille", 5.37, 43.3, 7], ["Lyon", 4.83, 45.76, 7], ["Zurich", 8.54, 47.37, 6], ["Copenhague", 12.57, 55.68, 7], ["Dublin", -6.26, 53.35, 6], ["Edimbourg", -3.19, 55.95, 6], ["Naples", 14.27, 40.85, 7], ["Venise", 12.33, 45.44, 5], ["Athenes", 23.73, 37.97, 8], ["Bordeaux", -0.58, 44.84, 6], ["Hambourg", 9.99, 53.55, 6], ["Cologne", 6.96, 50.94, 6], ["Seville", -5.98, 37.39, 6], ["Valence", -0.38, 39.47, 6], ["Turin", 7.69, 45.07, 6], ["Francfort", 8.68, 50.11, 6], ["Manchester", -2.24, 53.48, 6]];
  const roofs = [["z", "y", "x"], ["y", "x", "p"], ["t", "s", "s"], ["A", "z", "y"]], walls = [["B", "C"], ["w", "v"], ["i", "h"]];
  CITIES.forEach(([n, lon, lat, cnt]) => { const [cx, cy] = ll(lon, lat); for (let k = 0; k < cnt * 6; k++) { if (k > 0 && (k + 1) % 7 === 0 && cnt <= 0) break; } let placed = 0;
    for (let k = 0; k < cnt * 30 && placed < cnt * 2; k++) { const a = R() * 6.2832, d = Math.sqrt(R()) * (7 + cnt * 1.4), x = Math.round(cx + Math.cos(a) * d * 1.3), y = Math.round(cy + Math.sin(a) * d); if (!free(x + 4, y - 4, 5)) continue; claim(x + 4, y - 4, 5); house(x, y, 8 + Math.floor(R() * 3), 9 + Math.floor(R() * 3), roofs[Math.floor(R() * 4)], walls[Math.floor(R() * 3)]); placed++; } });
  // les symboles : à gauche/à droite des villes pour rester sur la terre
  const LMK = [["eiffel", "Paris", 2.35, 48.86, 0, -2], ["bigben", "Londres", -0.12, 51.5, -5, 4], ["colisee", "Rome", 12.5, 41.9, 8, 2], ["sagrada", "Barcelone", 2.17, 41.4, -16, 2], ["brandebourg", "Berlin", 13.4, 52.5, 0, 8], ["parthenon", "Athènes", 23.73, 37.97, -16, -10]];
  LMK.forEach(([nm, city, lon, lat, dx, dy]) => { const [x, y] = ll(lon, lat); blit(nm, x + dx, y + dy); });

  // forêts : densité par zone (feuillus du nord et de l'ouest, conifères sur les reliefs et au nord)
  for (let k = 0; k < 42000; k++) {
    const x = Math.floor(R() * W), y = Math.floor(R() * H), i = y * W + x; if (!land[i]) continue;
    const lat = M.lat1 - (y / H) * (M.lat1 - M.lat0), lon = M.lon0 + (x / W) * (M.lon1 - M.lon0), e = elev(x, y), di = dLand[i] / 3; if (di < 7 || e > 0.62 || farm[i]) continue;
    const dry = clamp((45.8 - lat) / 5.5) * 0.85 + (lon < -1 && lat < 42 && lat > 37.5 ? 0.45 : 0);
    const dens = clamp(0.62 - dry * 0.7 + clamp((lat - 50) / 9) * 0.35 + (e > 0.2 ? 0.18 : 0) + (fbm(x / 22, y / 22, seed + 31) - 0.5) * 0.7, 0, 0.95);
    if (R() > dens * 0.42) continue;
    const r = 3 + Math.floor(R() * 3), pine = lat > 53 || e > 0.2 ? R() < 0.7 : R() < 0.18;
    if (!free(x, y + 2, r - 1)) continue; claim(x, y + 2, r - 1); tree(x, y, pine ? 3 : r, pine);
  }
  sprites.filter((s) => s.y < 1000).sort((a, b) => a.y - b.y).forEach((s) => s.draw());
  sprites.filter((s) => s.y >= 1000).sort((a, b) => a.y - b.y).forEach((s) => s.draw());
  return { W, H, g, seed, pos: Object.fromEntries(LMK.map(([nm, city, lon, lat, dx, dy]) => { const [x, y] = ll(lon, lat); return [city, [x + dx, y + dy]]; })) };
}
