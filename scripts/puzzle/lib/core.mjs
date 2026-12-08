/* The pixel-art kit shared by the fresco generators: ONE palette, ONE light (top left), small noise and random helpers, and the analysis of a piece.
   Everything here is deterministic: the same seed always draws the same world. */
export const P = {
  a: "#0a2540", b: "#10456f", c: "#1a6b97", d: "#2c91b1", e: "#5fbcc8", f: "#b4ebe1",           // eau
  g: "#b0703a", h: "#d29a50", i: "#e9c071", j: "#f7de9e",                                       // sable
  k: "#12301d", l: "#1f5a2e", m: "#2f8238", n: "#5ca83c", o: "#a0d14e",                         // végétation
  p: "#35200f", q: "#6a4426", r: "#98693a",                                                     // bois / terre
  s: "#232836", t: "#4a5368", u: "#7e89a0", v: "#b5bece", w: "#eef1f5",                         // pierre / acier
  x: "#6e241d", y: "#b4432c", z: "#e07a3e", A: "#f3b548",                                       // toits / ocres
  B: "#eadcbc", C: "#c8a878", D: "#d4546a", E: "#8d63c4",                                       // enduit / fleurs / corail
};
const DARK = { f: "e", e: "d", d: "c", c: "b", b: "a", a: "a", j: "i", i: "h", h: "g", g: "q", o: "n", n: "m", m: "l", l: "k", k: "k", r: "q", q: "p", p: "p", w: "v", v: "u", u: "t", t: "s", s: "s", B: "C", C: "r", y: "x", z: "y", x: "x", A: "z", D: "y", E: "t" };
const LIGHT = { a: "b", b: "c", c: "d", d: "e", e: "f", f: "f", g: "h", h: "i", i: "j", j: "j", k: "l", l: "m", m: "n", n: "o", o: "o", p: "q", q: "r", r: "h", s: "t", t: "u", u: "v", v: "w", w: "w", x: "y", y: "z", z: "A", A: "A", B: "w", C: "B" };
export const dark = (c) => DARK[c] || c, light = (c) => LIGHT[c] || c;

export function rng(seed) { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function hash2(x, y, s) { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, s) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
export function fbm(x, y, s, o = 4) { let a = 0, amp = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { a += amp * vnoise(x * f, y * f, s + i * 17); n += amp; f *= 2; amp *= 0.5; } return a / n; }
const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
const bay = (x, y) => (BAYER[y & 3][x & 3] + 0.5) / 16;
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const rgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
export const lum = (c) => { const [r, g, b] = rgb(P[c]); return 0.299 * r + 0.587 * g + 0.114 * b; };
// analyse d'une pièce (carré de n × n pixels d'art) : variance de luminosité, contours, couleurs distinctes
export function pieceStats(art, px, py, n) {
  const { W, g } = art; let sum = 0, sum2 = 0, edges = 0; const set = new Set(); let key = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const c = g[(py * n + y) * W + (px * n + x)], l = lum(c); sum += l; sum2 += l * l; set.add(c); key += c;
    if (x > 0) { const c2 = g[(py * n + y) * W + (px * n + x - 1)]; if (Math.abs(lum(c2) - l) > 18) edges++; }
    if (y > 0) { const c2 = g[(py * n + y - 1) * W + (px * n + x)]; if (Math.abs(lum(c2) - l) > 18) edges++; }
  }
  const N = n * n, mean = sum / N, sd = Math.sqrt(Math.max(0, sum2 / N - mean * mean));
  return { sd, edges, colors: set.size, key, mean };
}
// signature 8 × 8 de luminosité d'une pièce (moyenne de blocs 2 × 2) pour mesurer la ressemblance entre pièces
export function pieceSig(art, px, py, n) {
  const { W, g } = art, k = n / 8, out = [];
  for (let by = 0; by < 8; by++) for (let bx = 0; bx < 8; bx++) { let s = 0; for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) s += lum(g[(py * n + by * k + y) * W + (px * n + bx * k + x)]); out.push(s / (k * k)); }
  return out;
}
export const sigDist = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
