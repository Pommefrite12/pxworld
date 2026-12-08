/* Symboles des lieux : les monuments et paysages les plus connus, dessinés en pixel art avec la palette de la fresque.
   Même lumière (haut-gauche), contour sombre, trois tons par volume. Dessinés par code pour juger la direction, pas l'œuvre finale. */
import * as F from "./core.mjs";
export class Spr {
  constructor(w, h) { this.w = w; this.h = h; this.g = new Array(w * h).fill("."); }
  get(x, y) { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= this.w || y >= this.h ? null : this.g[y * this.w + x]; }
  px(x, y, c) { x = Math.round(x); y = Math.round(y); if (c && x >= 0 && y >= 0 && x < this.w && y < this.h) this.g[y * this.w + x] = c; return this; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c); return this; }
  // volume vertical : bord gauche clair, milieu, droite sombre ; une arête claire en haut
  box(x, y, w, h, cols) { const [l, m, d] = cols, a = Math.max(1, Math.round(w * 0.28)); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, i < a ? l : i >= w - a ? d : m); for (let i = 0; i < w; i++) this.px(x + i, y, cols[3] || l); return this; }
  tri(cx, top, h, half, cols) { for (let j = 0; j < h; j++) { const hw = (j / Math.max(1, h - 1)) * half; for (let i = -Math.ceil(hw); i <= Math.ceil(hw); i++) { if (Math.abs(i) > hw + 0.01) continue; this.px(cx + i, top + j, i < -0.4 ? cols[0] : i > 0.4 ? cols[2] : cols[1]); } } return this; }
  ell(cx, cy, rx, ry, cols) { for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) { const d = (x * x) / (rx * rx) + (y * y) / (ry * ry); if (d > 1.02) continue; const lit = -x / rx * 0.6 - y / ry * 0.8; this.px(cx + x, cy + y, lit > 0.45 ? cols[0] : lit > 0 ? cols[1] : lit > -0.5 ? cols[2] : cols[3] || cols[2]); } return this; }
  line(x0, y0, x1, y1, c, t = 1) { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / (n || 1), y = y0 + (y1 - y0) * i / (n || 1); for (let a = 0; a < t; a++) for (let b = 0; b < t; b++) this.px(x + a - (t >> 1), y + b - (t >> 1), c); } return this; }
  cut(x, y, w, h) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, "."); return this; }
  blit(s, x, y) { for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) { const c = s.g[j * s.w + i]; if (c !== ".") this.px(x + i, y + j, c); } return this; }
  outline(c) { const add = []; for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) { if (this.g[y * this.w + x] !== ".") continue; if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const v = this.get(x + dx, y + dy); return v && v !== "." && v !== c; })) add.push([x, y]); } add.forEach(([x, y]) => this.px(x, y, c)); return this; }
}
const STONE = ["j", "i", "h", "j"], SAND = ["B", "C", "r", "w"], RED = ["z", "y", "x", "A"], WHITE = ["w", "v", "u", "w"], BRONZE = ["C", "r", "q", "i"], GREEN = ["o", "n", "m", "o"], SLATE = ["u", "t", "s", "v"];

export const L = {};
/* ---------- EUROPE ---------- */
L.eiffel = () => { const s = new Spr(40, 60), cx = 20;
  const half = (y) => y < 8 ? 0.7 + y * 0.12 : y < 26 ? 1.6 + (y - 8) * 0.17 : y < 41 ? 4.6 + (y - 26) * 0.27 : 8.7 + (y - 41) * 0.42;
  for (let y = 0; y < 60; y++) { const h = half(y);
    for (let x = -Math.ceil(h); x <= Math.ceil(h); x++) { if (Math.abs(x) > h) continue;
      const edge = Math.abs(Math.abs(x) - h) < 1.2, c = edge ? (x < 0 ? "C" : "q") : ((x + y) % 4 === 0 ? "r" : (x - y) % 4 === 0 ? "i" : "p");
      s.px(cx + x, y, y < 26 && !edge ? ((x + y) % 3 ? "r" : "p") : c); } }
  for (const py of [27, 41]) { const h = half(py) + 2; for (let x = -Math.ceil(h); x <= Math.ceil(h); x++) { s.px(cx + x, py, "i"); s.px(cx + x, py + 1, "q"); } }
  // arche entre les pieds
  for (let y = 44; y < 60; y++) for (let x = -12; x <= 12; x++) { const d = Math.hypot(x / 9.5, (y - 60) / 15); if (d < 1 && Math.abs(x) < half(y) - 2.5) s.px(cx + x, y, "."); }
  s.px(cx, 0, "i"); s.px(cx, -0, "i"); s.rect(cx - 1, 54, 2, 0, "q");
  return s.outline("p"); };
L.colisee = () => { const s = new Spr(56, 34), cx = 28, cy = 18, rx = 26, ry = 10, hh = 11;
  const yf = (x) => cy + ry * Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2)), yb = (x) => cy - ry * Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2));
  const hAt = (x) => x > cx + 9 ? Math.max(3, hh - (x - cx - 9) * 0.55 - (((x * 7) % 3) | 0)) : hh;
  for (let x = cx - rx; x <= cx + rx; x++) { const f = yf(x), b = yb(x), h = hAt(x), top = Math.round(b - h), rimF = Math.round(f - h);
    for (let y = top; y <= Math.round(f); y++) { let c; if (y < top + 2) c = "B"; else if (y < rimF) c = "C"; else { const k = y - rimF; c = (x < cx - 6) ? "B" : x > cx + 8 ? "r" : "C"; if (k === 0) c = "w"; }
      s.px(x, y, c); }
    // arènes
    for (let y = Math.round(b - h + 3); y < rimF; y++) if (((x - cx) / rx) ** 2 + ((y - (cy - hh + 2)) / (ry - 2)) ** 2 < 0.55) s.px(x, y, "j");
    // arcades sur le mur de face, 3 étages
    for (let tier = 0; tier < 3; tier++) { const ty = Math.round(f) - 2 - tier * 3.4; if (ty < rimF + 1) continue; if ((Math.round(x) % 4) === 1) { s.px(x, ty, "s"); s.px(x, ty - 1, "s"); s.px(x + 1, ty, "s"); s.px(x + 1, ty - 1, "s"); } } }
  return s.outline("p"); };
L.bigben = () => { const s = new Spr(46, 62);
  // Palais de Westminster
  s.box(0, 44, 34, 17, ["j", "i", "h", "w"]); for (let i = 3; i < 32; i += 4) { s.rect(i, 49, 2, 4, "q"); s.rect(i, 55, 2, 3, "q"); } for (const x of [4, 14, 24]) { s.tri(x + 1, 38, 7, 3, ["i", "i", "h"]); s.px(x + 1, 37, "A"); }
  // tour
  s.box(31, 10, 13, 51, ["j", "i", "h", "w"]); s.rect(32, 44, 11, 1, "g");
  for (const y of [24, 36, 46]) s.rect(31, y, 13, 1, "g");
  // cadran
  s.ell(37, 20, 5, 5, ["w", "w", "B", "C"]); for (let a = 0; a < 12; a++) s.px(37 + Math.round(Math.cos(a / 12 * 6.2832) * 4), 20 + Math.round(Math.sin(a / 12 * 6.2832) * 4), "p"); s.line(37, 20, 37, 17, "p"); s.line(37, 20, 40, 21, "p");
  // beffroi et flèche
  for (let k = 0; k < 4; k++) { s.rect(33 + k * 3, 11, 2, 4, "q"); }
  s.rect(30, 8, 15, 3, "h"); s.tri(37, -1, 12, 8, ["t", "u", "s"]); s.px(37, -1, "A"); s.px(37, 0, "A");
  return s.outline("p"); };
L.sagrada = () => { const s = new Spr(54, 66);
  s.box(2, 46, 50, 19, ["j", "i", "h", "w"]); for (let i = 5; i < 50; i += 5) { s.rect(i, 52, 2, 8, "q"); s.px(i, 51, "q"); }
  const T = [[6, 22, 7], [16, 10, 8], [27, 2, 9], [38, 12, 8], [47, 24, 7]];
  T.forEach(([x, top, w]) => { s.box(x - (w >> 1), top, w, 49 - top, ["j", "i", "h", "w"]);
    for (let y = top + 3; y < 49; y += 4) { s.px(x - 2, y, "g"); s.px(x + 1, y, "g"); s.px(x, y + 1, "q"); }
    s.tri(x, top - 7, 8, (w >> 1) + 1, ["i", "h", "g"]); s.ell(x, top - 9, 2, 2, ["j", "A", "z", "z"]); s.px(x, top - 12, "A"); });
  return s.outline("p"); };
L.brandebourg = () => { const s = new Spr(56, 40);
  s.rect(2, 36, 52, 3, "h"); s.rect(4, 33, 48, 3, "i");
  for (let i = 0; i < 6; i++) { s.box(6 + i * 8, 14, 5, 19, ["j", "i", "h", "w"]); s.rect(5 + i * 8, 13, 7, 2, "j"); s.rect(5 + i * 8, 32, 7, 2, "h"); }
  s.rect(2, 9, 52, 5, "i"); s.rect(2, 9, 52, 1, "j"); s.rect(2, 13, 52, 1, "g"); for (let i = 3; i < 52; i += 3) s.px(i, 11, "g");
  s.rect(14, 4, 28, 5, "C"); s.rect(14, 4, 28, 1, "B");
  // quadrige
  for (let k = 0; k < 4; k++) { s.box(18 + k * 5, 0, 3, 4, ["o", "n", "m"]); s.px(19 + k * 5, -1, "o"); }
  s.box(36, -4, 3, 8, ["o", "n", "m"]);
  s.cut(0, 0, 0, 0);
  return s.outline("p"); };
L.parthenon = () => { const s = new Spr(60, 36);
  // l'Acropole
  for (let y = 26; y < 36; y++) for (let x = 0; x < 60; x++) { const e = Math.abs(x - 30) / 30; if (e < 1 - (y - 26) * 0.01) s.px(x, y, x < 22 ? "r" : x < 44 ? "q" : "p"); }
  s.rect(2, 25, 56, 2, "C"); s.rect(4, 23, 52, 2, "B");
  for (let i = 0; i < 8; i++) s.box(6 + i * 6, 11, 4, 12, ["w", "B", "C"]);
  s.rect(4, 8, 52, 3, "B"); s.rect(4, 8, 52, 1, "w");
  for (let j = 0; j < 7; j++) { const hw = 26 - j * 3.7; for (let x = -Math.ceil(hw); x <= Math.ceil(hw); x++) if (Math.abs(x) <= hw) s.px(30 + x, 7 - j, j % 2 ? "C" : "B"); }
  s.rect(24, 3, 12, 3, "r");
  return s.outline("p"); };
/* ---------- ÉGYPTE ---------- */
L.pyramides = () => { const s = new Spr(72, 40);
  const pyr = (cx, base, w, h) => { for (let dy = 0; dy < h; dy++) { const hw = dy / h * (w / 2), y = base - h + dy; for (let dx = -Math.ceil(hw); dx <= Math.ceil(hw); dx++) { if (Math.abs(dx) > hw) continue; const edge = Math.abs(Math.abs(dx) - hw) < 1; s.px(cx + dx, y, edge ? (dx < 0 ? "r" : "q") : dx < 0 ? (dy % 3 ? "j" : "i") : (dy % 3 ? "h" : "g")); } } };
  pyr(46, 30, 40, 26); pyr(24, 30, 28, 18); pyr(64, 32, 20, 12);
  // Sphinx
  s.box(6, 31, 16, 5, ["i", "h", "g"]); s.box(2, 33, 8, 3, ["i", "h", "g"]); s.box(5, 26, 6, 7, ["i", "h", "g"]); s.rect(4, 25, 8, 2, "A"); s.rect(4, 27, 2, 6, "A"); s.rect(10, 27, 2, 6, "A"); s.px(6, 29, "p"); s.px(9, 29, "p");
  for (let x = 0; x < 72; x++) s.px(x, 37 + (x % 5 === 0 ? 1 : 0), "i");
  return s.outline("p"); };
/* ---------- AMÉRIQUES ---------- */
L.liberte = () => { const s = new Spr(34, 66);
  s.box(8, 48, 18, 12, SLATE); s.rect(6, 58, 22, 3, "u"); s.rect(4, 61, 26, 4, "t"); s.rect(9, 46, 16, 2, "v");
  for (let y = 22; y < 48; y++) { const hw = 3.6 + (y - 22) * 0.16; for (let x = -Math.ceil(hw); x <= Math.ceil(hw); x++) { if (Math.abs(x) > hw) continue; s.px(17 + x, y, x < -hw * 0.35 ? "o" : x > hw * 0.35 ? "m" : (y + x) % 5 === 0 ? "l" : "n"); } }
  s.ell(17, 20, 4, 3, ["o", "n", "m", "l"]); s.ell(17, 15, 3, 3, ["o", "n", "m", "l"]);
  for (let k = -3; k <= 3; k++) s.line(17, 13, 17 + k * 3.4, 8 - 2 + Math.abs(k) * 0.9, "o");
  s.line(13, 21, 9, 10, "n", 2); s.line(9, 10, 8, 6, "n", 2); s.rect(5, 4, 5, 2, "A"); s.ell(7, 0, 2, 3, ["j", "A", "z", "z"]);
  s.box(22, 24, 6, 8, ["v", "u", "t"]); s.line(21, 22, 23, 26, "m", 2);
  return s.outline("k"); };
L.christ = () => { const s = new Spr(52, 60);
  // montagne du Corcovado
  for (let y = 36; y < 60; y++) { const hw = 5 + (y - 36) * 0.95; for (let x = -Math.ceil(hw); x <= Math.ceil(hw); x++) { if (Math.abs(x) > hw) continue; s.px(26 + x, y, x < -4 ? "n" : x < 3 ? "m" : "l"); if (hash(x, y) > 0.9) s.px(26 + x, y, "o"); } }
  // piédestal
  s.box(21, 30, 10, 8, SLATE);
  // statue : tunique, bras tendus, tête
  s.box(23, 12, 6, 20, WHITE); s.box(4, 13, 44, 4, WHITE); s.rect(4, 16, 44, 1, "u"); s.rect(2, 14, 3, 3, "u"); s.rect(47, 14, 3, 3, "u");
  s.ell(26, 8, 3, 3, ["w", "w", "v", "u"]); s.rect(24, 17, 4, 8, "v");
  // nuages
  for (const [x, y, r] of [[8, 50, 6], [42, 44, 7], [14, 40, 4]]) s.ell(x, y, r, 3, ["w", "w", "v", "v"]);
  return s.outline("s"); };
function hash(x, y) { return F.hash2(x, y, 5); }
/* ---------- ASIE ---------- */
L.fuji = () => { const s = new Spr(76, 48);
  for (let y = 2; y < 34; y++) { const hw = (y - 2) * 0.98; for (let x = -Math.ceil(hw); x <= Math.ceil(hw); x++) { if (Math.abs(x) > hw) continue; const snow = y < 14 + (((x * 5) % 3) | 0) + Math.abs(x) * 0.18; s.px(38 + x, y, snow ? (x < 0 ? "w" : "v") : x < -2 ? "u" : x < 6 ? "t" : "s"); } }
  for (let y = 30; y < 38; y++) for (let x = 0; x < 76; x++) { const hw = 38 + (y - 30) * 0.2; if (Math.abs(x - 38) < hw) { const c = s.get(x, y); if (c === "." ) s.px(x, y, (x + y) % 4 ? "m" : "l"); } }
  // lac et reflet
  for (let y = 38; y < 48; y++) for (let x = 0; x < 76; x++) s.px(x, y, (x + y * 2) % 7 === 0 ? "e" : y % 3 === 0 ? "c" : "d");
  // cerisiers
  for (const [x, y] of [[8, 34], [66, 33], [58, 36]]) { s.box(x, y, 2, 7, ["q", "p", "p"]); s.ell(x + 1, y - 4, 6, 5, ["w", "D", "y", "y"]); s.ell(x - 2, y - 2, 3, 3, ["w", "D", "D", "y"]); }
  // torii
  s.box(14, 22, 3, 18, RED); s.box(27, 22, 3, 18, RED); s.rect(11, 20, 22, 3, "z"); s.rect(10, 18, 24, 2, "p"); s.rect(14, 26, 16, 2, "y");
  return s.outline("p"); };
L.taj = () => { const s = new Spr(78, 52);
  // bassin
  for (let y = 40; y < 52; y++) for (let x = 14; x < 64; x++) s.px(x, y, y % 3 === 1 ? "e" : "d");
  // plate-forme
  s.rect(10, 34, 58, 6, "B"); s.rect(10, 34, 58, 1, "w"); s.rect(8, 39, 62, 2, "C");
  // corps central et iwan
  s.box(26, 20, 26, 14, WHITE); s.cut(35, 22, 8, 12); s.rect(35, 22, 8, 12, "t"); s.rect(36, 23, 6, 1, "s");
  // grand dôme
  s.ell(39, 12, 8, 9, ["w", "w", "v", "u"]); s.rect(37, 20, 4, 2, "v"); s.px(39, 2, "A"); s.px(39, 1, "A"); s.px(39, 0, "A");
  // petits dômes
  for (const x of [28, 50]) { s.ell(x, 19, 3, 3, ["w", "w", "v", "u"]); s.px(x, 15, "A"); }
  // minarets
  for (const x of [12, 64]) { s.box(x, 12, 4, 24, WHITE); s.ell(x + 1, 10, 3, 3, ["w", "w", "v", "u"]); s.px(x + 1, 6, "A"); s.rect(x - 1, 22, 6, 1, "v"); s.rect(x - 1, 30, 6, 1, "v"); }
  return s.outline("u"); };
L.muraille = () => { const s = new Spr(84, 40);
  for (let x = 0; x < 84; x++) { const ridge = 22 - Math.sin(x / 11) * 5 - (x / 84) * 12; for (let y = Math.round(ridge); y < 40; y++) s.px(x, y, y > ridge + 7 ? ((x + y) % 5 ? "l" : "m") : ((x + y) % 4 ? "m" : "n")); }
  let px = 0, py = 24; const pts = [[0, 24], [16, 18], [30, 21], [46, 11], [62, 14], [83, 4]];
  for (let i = 0; i < pts.length - 1; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1]; const n = x1 - x0; for (let k = 0; k <= n; k++) { const x = x0 + k, y = Math.round(y0 + (y1 - y0) * k / n); s.px(x, y - 2, k % 3 ? "C" : "p"); s.px(x, y - 1, "B"); s.px(x, y, "C"); s.px(x, y + 1, "r"); s.px(x, y + 2, "q"); } }
  pts.forEach(([x, y]) => { s.box(x - 3, y - 9, 7, 9, ["C", "r", "q"]); s.rect(x - 4, y - 11, 9, 2, "y"); s.rect(x - 3, y - 13, 7, 2, "z"); s.px(x - 1, y - 6, "p"); s.px(x + 1, y - 6, "p"); });
  return s.outline("p"); };
/* ---------- OCÉANIE ---------- */
L.sydney = () => { const s = new Spr(76, 38);
  for (let y = 28; y < 38; y++) for (let x = 0; x < 76; x++) s.px(x, y, y % 3 === 1 ? "e" : (x + y) % 6 === 0 ? "f" : "d");
  s.rect(4, 26, 68, 3, "B"); s.rect(6, 28, 64, 2, "C");
  const sail = (x0, base, w, h, dir) => { for (let i = 0; i < w; i++) { const t = i / (w - 1), top = base - Math.round(h * (1 - Math.pow(t, 1.7))); for (let y = top; y <= base; y++) { const rib = i % 3 === 0; s.px(dir > 0 ? x0 + i : x0 - i, y, rib ? "v" : (y - top < 2 ? "w" : "B")); } } };
  sail(6, 26, 26, 20, 1); sail(22, 26, 28, 24, 1); sail(44, 26, 26, 18, 1);
  sail(70, 26, 20, 14, -1); sail(40, 26, 14, 12, -1);
  return s.outline("u"); };
/* ---------- RUSSIE ---------- */
L.basile = () => { const s = new Spr(62, 68);
  s.box(4, 46, 54, 20, ["y", "x", "p"]); for (let i = 8; i < 54; i += 5) { s.rect(i, 54, 2, 5, "s"); s.rect(i, 48, 2, 2, "A"); }
  s.rect(3, 44, 56, 3, "B");
  s.box(23, 14, 16, 32, ["B", "C", "r"]); for (let y = 18; y < 44; y += 6) s.rect(23, y, 16, 1, "y"); for (let y = 20; y < 44; y += 6) { s.px(28, y, "s"); s.px(33, y, "s"); }
  s.tri(31, -4, 20, 10, ["m", "n", "l"]); for (let y = 0; y < 18; y += 3) s.line(22 + 2 + (y >> 2), y + 6, 40 - 2 - (y >> 2), y, "w"); s.px(31, -5, "A"); s.px(31, -6, "A");
  const onion = (cx, top, r, cols, h) => { for (let y = 0; y < h; y++) { const t = y / (h - 1), hw = r * Math.sin(Math.min(1, t * 1.35) * 1.5708) * (1 - Math.max(0, t - 0.7) * 3); for (let x = -Math.ceil(hw); x <= Math.ceil(hw); x++) { if (Math.abs(x) > hw) continue; s.px(cx + x, top + h - 1 - y, cols[(Math.abs(x) + y) % cols.length]); } } s.px(cx, top - 1, "A"); s.px(cx, top - 2, "A"); };
  onion(9, 22, 7, ["z", "A"], 20); onion(53, 22, 7, ["n", "w"], 20); onion(16, 30, 6, ["d", "A", "w"], 16); onion(46, 30, 6, ["D", "w"], 16);
  for (const x of [9, 53]) s.rect(x - 3, 40, 7, 6, "B"); for (const x of [16, 46]) s.rect(x - 3, 44, 7, 3, "B");
  return s.outline("p"); };
/* ---------- AMÉRIQUE DU SUD / OUEST ---------- */
L.machu = () => { const s = new Spr(76, 46);
  for (let y = 0; y < 30; y++) { const hw = 3 + y * 0.9; for (let x = -Math.ceil(hw); x <= Math.ceil(hw); x++) { if (Math.abs(x) > hw) continue; s.px(52 + x, y, x < -3 ? "m" : x < 4 ? "l" : "k"); if (F.hash2(x, y, 3) > 0.92) s.px(52 + x, y, "n"); } }
  for (let y = 22; y < 46; y++) for (let x = 0; x < 76; x++) { const band = Math.floor((y - 22) / 4); if (x > 2 + band * 2 && x < 74 - band * 1) s.px(x, y, band % 2 ? ((x + y) % 7 ? "n" : "o") : ((x + y) % 5 ? "m" : "n")); }
  for (let band = 0; band < 6; band++) { const y = 26 + band * 4; for (let x = 4 + band * 2; x < 72; x++) s.px(x, y, "u"); for (let x = 4 + band * 2; x < 72; x++) s.px(x, y + 1, "t"); }
  for (const [x, y, w] of [[26, 28, 8], [38, 32, 9], [22, 38, 7], [44, 40, 8]]) { s.box(x, y - 6, w, 6, ["v", "u", "t"]); s.rect(x - 1, y - 9, w + 2, 3, "i"); s.rect(x, y - 10, w, 1, "j"); s.px(x + 2, y - 3, "s"); }
  return s.outline("k"); };
L.goldengate = () => { const s = new Spr(88, 42);
  for (let y = 30; y < 42; y++) for (let x = 0; x < 88; x++) s.px(x, y, y % 3 === 1 ? "d" : (x + y) % 7 === 0 ? "e" : "c");
  s.rect(0, 28, 88, 3, "s"); s.rect(0, 28, 88, 1, "t");
  for (const tx of [22, 66]) { s.box(tx - 2, 2, 5, 30, RED); s.rect(tx - 3, 9, 7, 2, "z"); s.rect(tx - 3, 20, 7, 2, "z"); s.rect(tx - 3, 1, 7, 2, "A"); }
  const cable = (x0, x1, y0, ysag, tx0, tx1) => { for (let x = x0; x <= x1; x++) { const t = (x - x0) / (x1 - x0), y = Math.round(y0 + (ysag - y0) * 4 * t * (1 - t) * 1.0 ); s.px(x, y, "y"); s.px(x, y + 1, "x"); if (x % 4 === 0) s.line(x, y + 2, x, 28, "x"); } };
  // câble principal entre les pylônes, puis câbles de rive
  for (let x = 22; x <= 66; x++) { const t = (x - 22) / 44, y = Math.round(3 + 18 * 4 * t * (1 - t)); s.px(x, y, "z"); s.px(x, y + 1, "y"); if (x % 4 === 0) s.line(x, y + 2, x, 28, "x"); }
  for (let x = 0; x <= 22; x++) { const y = Math.round(22 - (x / 22) * 19); s.px(x, y, "z"); s.px(x, y + 1, "y"); if (x % 4 === 0) s.line(x, y + 2, x, 28, "x"); }
  for (let x = 66; x <= 87; x++) { const y = Math.round(3 + ((x - 66) / 21) * 19); s.px(x, y, "z"); s.px(x, y + 1, "y"); if (x % 4 === 0) s.line(x, y + 2, x, 28, "x"); }
  for (let x = 0; x < 88; x += 5) { s.px(x + F.hash2(x, 1, 2) * 3, 36 + (x % 2), "w"); }
  return s.outline("p"); };
