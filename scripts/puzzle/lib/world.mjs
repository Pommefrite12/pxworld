/* The illustrated planisphere: the whole world in the map's own projection (Mercator, as Hieropix), with the REAL coasts (the site's geographic data),
   sea and relief, climates (deserts, forests, taiga, tundra, ice), rivers, lakes, fields, forests, towns and the world's best-known landmarks at their
   real coordinates. Drawn by code and deterministic: the same mask always gives the same picture.
   `M` is the land mask (see mask.mjs): { w, h, k, lon0, lon1, lat0, lat1, mask }; `k` map-grid pixels per art pixel.
   Returns { W, H, g, seed, pos }; `g` is one palette letter per art pixel (core.mjs), `pos` the place of every landmark (art px) for the "go to" menu. */
import * as F from "./core.mjs";
import { L as LANDMARKS, Spr } from "./landmarks.mjs";
import * as S from "./seasprites.mjs";
import { toXY, latAtY } from "./mask.mjs";

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const BAY = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], bay = (x, y) => (BAY[y & 3][x & 3] + 0.5) / 16;

/* ---------- the geography, in (lon, lat) ---------- */
// mountain ranges: a polyline, a width in degrees (w) and a height (h, 1 = the highest peaks)
const RIDGES = [
  { pts: [[-152, 63], [-145, 62.3]], w: 1.6, h: 0.8 }, { pts: [[-156, 68.3], [-146, 68.8]], w: 1.4, h: 0.45 },
  { pts: [[-129, 59], [-123, 54], [-117, 51], [-113, 47], [-109, 42], [-106, 37.5], [-106, 33]], w: 2.0, h: 0.8 },
  { pts: [[-122.5, 48.5], [-121.5, 44], [-120.5, 39], [-118.5, 36]], w: 1.2, h: 0.7 },
  { pts: [[-108.5, 30], [-105.5, 25], [-103, 21]], w: 1.4, h: 0.6 }, { pts: [[-101, 27.5], [-99, 22.5]], w: 1.2, h: 0.55 },
  { pts: [[-90.5, 15], [-86, 13.5], [-83.5, 10], [-81, 8.6]], w: 1.2, h: 0.5 },
  { pts: [[-84, 35], [-80.5, 38], [-75.5, 41.5], [-71.5, 44.5]], w: 1.4, h: 0.3 },
  { pts: [[-76, 8.5], [-76.5, 3], [-78.3, -1], [-78, -5], [-76, -10], [-73, -14], [-70, -18], [-68.5, -22], [-69, -27], [-70, -32], [-71, -38], [-72, -45], [-73, -50], [-72, -54]], w: 2.4, h: 0.95 },
  { pts: [[-72, 10], [-70, 8.3], [-67, 10.4]], w: 1.2, h: 0.55 },
  { pts: [[-9.5, 31], [-5.5, 33.2], [0, 35], [5, 36], [9.5, 36.7]], w: 1.4, h: 0.65 },
  { pts: [[36, 12.5], [39, 9.5], [41, 6]], w: 2.2, h: 0.65 }, { pts: [[35, 3], [36, -3], [34.5, -9], [33, -13]], w: 1.8, h: 0.5 },
  { pts: [[29, -27.5], [30, -30], [27.5, -31.5]], w: 1.2, h: 0.55 }, { pts: [[5, 23.5], [11, 21]], w: 2.2, h: 0.4 }, { pts: [[17, 21], [18.5, 19]], w: 1.4, h: 0.5 },
  { pts: [[9, 4.2], [10.5, 6.5]], w: 1.0, h: 0.5 },
  // Europe
  { pts: [[5.9, 44.2], [7, 45.3], [8.5, 46], [10.2, 46.5], [12.2, 46.7], [14.2, 46.5], [16.5, 47.4]], w: 1.7, h: 1.0 },
  { pts: [[-1.8, 43.1], [-0.2, 42.7], [1.5, 42.6], [3.1, 42.45]], w: 1.4, h: 0.9 },
  { pts: [[7.5, 44.1], [10.2, 44.3], [11.9, 43.5], [13.5, 42.3], [15.5, 40.8], [16.2, 39.3]], w: 1.2, h: 0.55 },
  { pts: [[17.5, 49.2], [19.7, 49.2], [22.5, 48.4], [24.5, 47.2], [25.8, 45.7]], w: 1.4, h: 0.62 },
  { pts: [[-6.2, 57.4], [-4.8, 56.9], [-3.8, 56.2]], w: 1.2, h: 0.6 }, { pts: [[2.6, 45.9], [3.3, 45], [3.4, 44.3]], w: 1.2, h: 0.4 },
  { pts: [[18, 43.2], [20, 42.3], [21.6, 41], [22, 39.5], [22.5, 38.5]], w: 1.6, h: 0.65 }, { pts: [[-5.5, 37], [-3.2, 37], [-2, 37.4]], w: 1.1, h: 0.55 },
  { pts: [[-5, 40.9], [-3.8, 40.9], [-2.5, 41.1]], w: 1.2, h: 0.45 }, { pts: [[6, 61.5], [9, 63], [13, 66], [17, 68], [21, 69.5]], w: 1.6, h: 0.5 },
  { pts: [[-19.5, 64.4], [-16.5, 64.8]], w: 1.4, h: 0.5 },
  // Asia
  { pts: [[60, 52], [59.5, 57], [60.5, 62], [62.5, 66], [66, 68.5]], w: 1.2, h: 0.4 }, { pts: [[38, 44.2], [42, 43.2], [47, 42]], w: 1.2, h: 0.8 },
  { pts: [[30, 37], [34, 37.2], [37.5, 38], [42, 38.2]], w: 1.4, h: 0.55 }, { pts: [[44, 37.5], [47, 34], [50, 31], [55, 27.2]], w: 1.4, h: 0.55 },
  { pts: [[67, 36.5], [71, 36.4], [75, 35.5], [78, 34], [80.5, 31], [84, 28.5], [88, 28], [92, 28.2], [95.5, 29.2], [98.5, 28]], w: 3.0, h: 1.0 },
  { pts: [[82, 32], [90, 32], [98, 32.5]], w: 5.5, h: 0.62 }, { pts: [[70, 41], [76, 42.2], [82, 43], [88, 43.4]], w: 1.6, h: 0.75 },
  { pts: [[86, 49], [92, 50.3], [98, 50.5]], w: 1.8, h: 0.6 }, { pts: [[80, 36.5], [90, 36.2], [98, 35.5]], w: 2.0, h: 0.7 },
  { pts: [[104, 34], [110, 34.2]], w: 1.2, h: 0.5 }, { pts: [[99, 27], [101, 23], [103, 21]], w: 1.2, h: 0.5 },
  { pts: [[105, 20], [107, 16.5], [108, 12]], w: 1.0, h: 0.4 }, { pts: [[137, 36.3], [138.7, 35.8]], w: 0.9, h: 0.7 }, { pts: [[140.5, 41], [141.5, 37]], w: 0.8, h: 0.35 },
  { pts: [[158.5, 52], [160, 55], [161.5, 58]], w: 1.4, h: 0.6 }, { pts: [[128, 66.5], [135, 64.5]], w: 1.6, h: 0.45 }, { pts: [[133, 44], [137, 48]], w: 1.2, h: 0.4 },
  { pts: [[73.2, 20], [75, 14.5], [77, 9.5]], w: 1.0, h: 0.4 }, { pts: [[97, 5], [101, -1], [104.5, -5]], w: 1.0, h: 0.5 },
  { pts: [[135, -4], [140, -5], [145, -6], [150, -8]], w: 1.2, h: 0.7 }, { pts: [[146, -18], [150, -25], [151.5, -32], [148, -37]], w: 1.2, h: 0.35 },
  { pts: [[168.5, -46], [170.5, -43.5], [172, -42]], w: 0.8, h: 0.6 }, { pts: [[100, 66], [108, 68]], w: 1.6, h: 0.3 },
];
// deserts, wet lands (the weights are the ellipses' centre lon, lat and half-widths in degrees)
const DRY = [[8, 23, 28, 8], [16, 29, 14, 3], [46, 24, 12, 8], [57, 36, 11, 6], [71, 27.5, 5, 4], [105, 43, 14, 5], [84, 39.5, 6, 3], [133, -26, 14, 7], [20, -23, 8, 6], [-110, 31, 7, 6], [-116, 39.5, 5, 4], [-70, -23, 1.6, 5], [-69, -44, 5, 6], [44, 8, 6, 4], [-15, 21, 4, 4], [27, 29, 5, 3]];
const WET = [[-62, -4, 14, 8], [21, -1, 9, 6], [110, 2, 15, 9], [-124, 50, 3, 6], [-85, 34, 8, 8], [112, 26, 10, 6], [137, 36, 6, 4], [48, -16, 2, 6], [-5, 6, 10, 3], [92, 25, 4, 2], [-76, 4, 3, 5], [10, 52, 18, 7], [-3, 54, 5, 5], [140, 44, 4, 4], [-50, -22, 4, 6], [145, -37, 3, 2], [172, -41, 3, 4], [-82, 9, 3, 4]];
// lakes: centre lon, lat, half-widths in degrees, rotation in degrees
const LAKES = [[-87.5, 47.7, 2.6, 1.0, -15], [-87, 44, 0.9, 2.3, 8], [-82, 45, 1.6, 1.0, -30], [-81, 42.2, 1.8, 0.5, -20], [-77.8, 43.7, 1.1, 0.45, 0], [33, -1.1, 1.6, 1.6, 0], [29.8, -6.5, 0.5, 3.6, 20], [108, 53.5, 0.8, 3.0, -50], [34.5, -12, 0.5, 2.5, 5], [-68.9, -15.8, 0.6, 0.9, -30], [-110, 52.5, 0.01, 0.01, 0], [-117, 61, 3.0, 0.9, 20], [-100, 54, 1.4, 1.6, 0], [60, 45, 0.8, 1.2, 0], [61.4, 63, 0.01, 0.01, 0], [30, 61, 2.0, 1.0, 40], [-96, 59, 0.01, 0.01, 0], [-109, 65, 3.2, 0.9, -10]];
// rivers (lon, lat from the source to the mouth)
const RIVERS = [
  [[-72, -4.5], [-68, -3.5], [-64, -3.3], [-60, -3.2], [-56, -2.3], [-52, -1.6], [-50, -0.5]], [[-65, -12], [-63.5, -8], [-60, -4]], [[-66, 5], [-67, 7], [-64, 8.2], [-61.5, 8.6]],
  [[-52, -25], [-55, -27], [-58, -33], [-58.4, -34.5]], [[-57, -17], [-58, -24], [-58, -27]], [[-95, 47], [-93, 44], [-91, 40], [-90, 36], [-91, 31], [-89.5, 29.2]],
  [[-110, 46], [-104, 47], [-98, 43], [-95, 40], [-90, 38.7]], [[-80, 40.5], [-85, 38.3], [-89, 37]], [[-106, 32], [-103, 29], [-99, 26.5], [-97.2, 25.9]],
  [[-109, 38], [-113, 36.5], [-114.7, 33], [-114.8, 32]], [[-118, 49], [-120, 46], [-123.8, 46.2]], [[-134, 61], [-142, 64], [-152, 64.5], [-163, 62.5]],
  [[-117, 61.5], [-124, 65], [-134, 68.5]], [[-80, 43.5], [-76, 44.2], [-72, 46.3], [-67, 49]],
  [[33, 0.4], [32, 4], [31.6, 10], [32.5, 15.6], [32.8, 19], [31.5, 22], [32.9, 25.7], [31.2, 30], [31.2, 31.4]], [[37, 11.5], [35, 12.8], [33.5, 14.5]],
  [[27, -11], [26, -6], [25, 0.5], [21, 0.5], [17, -2.5], [15.5, -4.3], [13, -5.8], [12.3, -6]], [[-10.5, 10.5], [-6, 13], [-2, 16.5], [2, 16], [4, 12], [6, 8], [6.2, 5]],
  [[24, -12], [27, -16], [30, -15.8], [33, -17.5], [36.5, -18.5]], [[26, -29.5], [20, -28.6], [16.5, -28.6]],
  [[4.8, 47.9], [3.3, 48.4], [2.35, 48.85], [1.2, 49.3], [0.2, 49.45]], [[4, 45.4], [3, 46.5], [2, 47.5], [0.7, 47.3], [-1, 47.25], [-2.2, 47.28]],
  [[6, 46.2], [5, 45.7], [4.85, 44.9], [4.7, 43.9], [4.7, 43.4]], [[9.5, 47.4], [8.2, 47.6], [7.6, 47.6], [7.7, 48.6], [8.4, 49.7], [7.5, 50.4], [6.9, 51.4], [6, 51.9], [4.1, 52]],
  [[8.5, 48], [10.5, 48.4], [13, 48.5], [16.4, 48.2], [19, 47.5], [21.5, 45], [24, 43.7], [27, 44.1], [29.5, 45.2]], [[34, 57], [40, 57], [44, 56.3], [46, 53], [44, 48.5], [47.5, 45.5]],
  [[32, 55], [31, 52], [32, 49], [34.5, 48], [33, 46.5], [32, 46.5]], [[14.4, 50.7], [13.3, 51.5], [12, 52.1], [10.5, 53.3], [9.5, 53.7]], [[7.2, 44.7], [9, 45.1], [11.5, 44.95], [12.3, 44.95]],
  [[-4, 43], [-2.5, 42.5], [-0.8, 41.7], [0.8, 41]], [[-2, 40.5], [-4, 39.9], [-6.5, 39.5], [-8.3, 39.1], [-9.3, 38.7]],
  [[84, 52], [82, 56], [78, 60], [73, 62], [69, 66.5], [72, 70]], [[92, 51], [92, 56], [87, 60], [86, 66], [83, 70]], [[108, 55], [115, 60], [126, 63], [127, 68], [127, 72]],
  [[120, 53], [127, 50], [135, 48.5], [140.5, 53]], [[91, 33.5], [98, 30], [104, 29], [110, 30.5], [115, 30], [119, 32], [121.5, 31.5]],
  [[96, 35], [101, 36], [106, 38], [110, 40.5], [111, 36], [114.5, 34.7], [118.5, 37.5]], [[100, 28], [99, 22], [102.5, 18], [105.8, 15], [105.5, 11], [106.7, 9.8]],
  [[79, 30.5], [80, 27], [84, 25.5], [88, 24.5], [90, 23]], [[73, 35], [72.5, 33], [70, 28], [68, 25], [67.5, 24]], [[92, 29.5], [94, 28], [92, 26], [90, 24]],
  [[38, 38], [40, 36], [44, 32], [47.5, 30.5]], [[97, 26], [96, 21], [95.5, 17], [95, 15.8]], [[148, -36], [144, -35.5], [140.5, -34.2], [139.3, -35.5]], [[147, -30], [144, -33]],
];
// towns: name, lon, lat, size (houses)
const CITIES = [["Paris", 2.35, 48.86, 14], ["Londres", -0.12, 51.5, 14], ["Rome", 12.5, 41.9, 11], ["Madrid", -3.7, 40.4, 10], ["Berlin", 13.4, 52.5, 11], ["Barcelone", 2.17, 41.4, 10], ["Lisbonne", -9.14, 38.72, 8],
  ["Amsterdam", 4.9, 52.37, 8], ["Vienne", 16.37, 48.2, 9], ["Varsovie", 21, 52.23, 8], ["Milan", 9.19, 45.46, 8], ["Athenes", 23.73, 37.97, 8], ["Istanbul", 29, 41, 11], ["Moscou", 37.6, 55.75, 14], ["Kiev", 30.5, 50.45, 8],
  ["Saint-Petersbourg", 30.3, 59.9, 8], ["Le Caire", 31.2, 30, 12], ["Alexandrie", 29.9, 31.2, 6], ["Lagos", 3.4, 6.5, 12], ["Nairobi", 36.8, -1.3, 8], ["Johannesburg", 28, -26.2, 9], ["Le Cap", 18.4, -33.9, 7],
  ["Casablanca", -7.6, 33.6, 7], ["Kinshasa", 15.3, -4.3, 9], ["Addis-Abeba", 38.7, 9, 7], ["Dakar", -17.4, 14.7, 6], ["Alger", 3, 36.7, 7], ["Tunis", 10.2, 36.8, 5], ["Riyad", 46.7, 24.7, 8], ["Teheran", 51.4, 35.7, 10],
  ["Bagdad", 44.4, 33.3, 8], ["Dubai", 55.3, 25.2, 7], ["Karachi", 67, 24.9, 9], ["Delhi", 77.2, 28.6, 14], ["Bombay", 72.9, 19.1, 13], ["Calcutta", 88.4, 22.6, 11], ["Dacca", 90.4, 23.8, 10], ["Bangkok", 100.5, 13.75, 10],
  ["Pekin", 116.4, 39.9, 13], ["Shanghai", 121.5, 31.2, 13], ["Canton", 113.3, 23.1, 11], ["Hong Kong", 114.2, 22.3, 9], ["Seoul", 127, 37.5, 11], ["Tokyo", 139.7, 35.7, 14], ["Osaka", 135.5, 34.7, 9], ["Manille", 121, 14.6, 9],
  ["Jakarta", 106.8, -6.2, 11], ["Singapour", 103.8, 1.35, 7], ["Hanoi", 105.8, 21, 8], ["Sydney", 151.2, -33.9, 10], ["Melbourne", 145, -37.8, 9], ["Perth", 115.9, -32, 6], ["Auckland", 174.8, -36.9, 6],
  ["New York", -74, 40.7, 14], ["Los Angeles", -118.2, 34, 12], ["Chicago", -87.6, 41.9, 11], ["Houston", -95.4, 29.8, 9], ["Toronto", -79.4, 43.7, 9], ["Montreal", -73.6, 45.5, 8], ["Vancouver", -123.1, 49.3, 7],
  ["Mexico", -99.1, 19.4, 13], ["La Havane", -82.4, 23.1, 6], ["Bogota", -74.1, 4.7, 9], ["Lima", -77, -12, 10], ["Sao Paulo", -46.6, -23.5, 13], ["Rio", -43.2, -22.9, 10], ["Buenos Aires", -58.4, -34.6, 11],
  ["Santiago", -70.7, -33.4, 8], ["Caracas", -66.9, 10.5, 7], ["Washington", -77, 38.9, 7], ["Miami", -80.2, 25.8, 7], ["San Francisco", -122.4, 37.8, 8], ["Anchorage", -150, 61.2, 4], ["Reykjavik", -21.9, 64.1, 4]];
// the landmarks: sprite, lon, lat, offset (art px) so that a crowded place (Europe) keeps them apart without moving them far from where they belong
const LMK = [["eiffel", "Paris", 2.35, 48.86, 3, 2], ["bigben", "Londres", -0.12, 51.5, -33, -9], ["colisee", "Rome", 12.5, 41.9, 0, 0], ["sagrada", "Barcelone", 2.17, 41.4, -41, 12],
  ["brandebourg", "Berlin", 13.4, 52.5, 8, 0], ["parthenon", "Athènes", 23.73, 37.97, 0, 0], ["basile", "Moscou", 37.62, 55.75, 0, 0], ["pyramides", "Gizeh", 31.13, 29.98, 0, 0],
  ["liberte", "New York", -74.04, 40.69, 0, 0], ["goldengate", "San Francisco", -122.48, 37.82, 0, 0], ["christ", "Rio", -43.21, -22.95, 0, 0], ["machu", "Machu Picchu", -72.55, -13.16, 0, 0],
  ["taj", "Agra", 78.04, 27.17, 0, 0], ["muraille", "Grande Muraille", 116, 40.4, 0, 0], ["fuji", "Mont Fuji", 138.73, 35.36, 0, 0], ["sydney", "Sydney", 151.21, -33.86, 0, 0]];
export const PLACE_IDS = { Paris: "paris", Londres: "london", Rome: "rome", Barcelone: "barcelona", Berlin: "berlin", "Athènes": "athens", Moscou: "moscow", Gizeh: "giza", "New York": "newyork",
  "San Francisco": "sanfrancisco", Rio: "rio", "Machu Picchu": "machupicchu", Agra: "agra", "Grande Muraille": "greatwall", "Mont Fuji": "fuji", Sydney: "sydney" };

/** A landmark's sprite often carries a rectangle of ground or water on one or more sides (a "sticker"): fade those sides into the map with a dithered edge. */
function soften(s) {
  const frac = (cells) => cells.filter(([x, y]) => s.g[y * s.w + x] !== ".").length / cells.length;
  const col = (x) => Array.from({ length: s.h }, (_, y) => [x, y]), row = (y) => Array.from({ length: s.w }, (_, x) => [x, y]);
  const side = { l: frac(col(0)) > 0.5, r: frac(col(s.w - 1)) > 0.5, b: frac(row(s.h - 1)) > 0.5, t: frac(row(0)) > 0.5 };
  if (!side.l && !side.r && !side.b && !side.t) return s;
  const out = new Spr(s.w, s.h);
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    const c = s.g[y * s.w + x]; if (c === ".") continue;
    let d = 99; if (side.l) d = Math.min(d, x); if (side.r) d = Math.min(d, s.w - 1 - x); if (side.b) d = Math.min(d, s.h - 1 - y); if (side.t) d = Math.min(d, y);
    if (d < 7 && bay(x * 3 + 1, y * 3 + 2) + (F.hash2(x, y, 99) - 0.5) * 0.35 > sstep(0, 7, d + 0.5)) continue;
    out.px(x, y, c);
  }
  return out;
}

export function paintWorld(M) {
  const W = M.w, H = M.h, K = M.k, land = M.mask, seed = 11, R = F.rng(seed), fbm = F.fbm, h2 = F.hash2;
  const A = toXY(M.lon0, M.lat1), X0 = A.x, Y0 = A.y;
  const ll = (lon, lat) => { const p = toXY(lon, lat); return [(p.x - X0) / K, (p.y - Y0) / K]; };
  const LAT = new Float32Array(H); for (let y = 0; y < H; y++) LAT[y] = latAtY(Y0 + (y + 0.5) * K);
  const lonOf = (x) => { const l = M.lon0 + ((x + 0.5) / W) * (M.lon1 - M.lon0); return l > 180 ? l - 360 : l; };
  const OC = ["e", "d", "c", "b", "a"], dark = F.dark, light = F.light;
  // the weight (0..1) of an ellipse in lon/lat
  const ell = (lon, lat, cx, cy, rx, ry) => { const dx = (lon - cx) / rx, dy = (lat - cy) / ry, d = Math.hypot(dx, dy); return 1 - sstep(0.62, 1.05, d); };

  // distance to the other medium (chamfer 3-4)
  function dist(target) { const INF = 1e6, d = new Int32Array(W * H).fill(INF); for (let i = 0; i < W * H; i++) if (land[i] === target) d[i] = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let v = d[i]; if (x > 0) v = Math.min(v, d[i - 1] + 3); if (y > 0) { v = Math.min(v, d[i - W] + 3); if (x > 0) v = Math.min(v, d[i - W - 1] + 4); if (x < W - 1) v = Math.min(v, d[i - W + 1] + 4); } d[i] = v; }
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; let v = d[i]; if (x < W - 1) v = Math.min(v, d[i + 1] + 3); if (y < H - 1) { v = Math.min(v, d[i + W] + 3); if (x < W - 1) v = Math.min(v, d[i + W + 1] + 4); if (x > 0) v = Math.min(v, d[i + W - 1] + 4); } d[i] = v; }
    return d; }
  const dSea = dist(1), dLand = dist(0);

  // relief: every ridge is drawn into a height field (max of Gaussians around its segments)
  const ELEV = new Float32Array(W * H);
  for (const r of RIDGES) {
    const p = r.pts.map(([a, b]) => ll(a, b)), wpx = (r.w * 111.1 * 2.2) / K, sg = wpx * 0.28, reach = Math.ceil(sg * 3.6);
    for (let s = 0; s < p.length - 1; s++) {
      const [ax, ay] = p[s], [bx, by] = p[s + 1], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - reach)), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + reach)), y0 = Math.max(0, Math.floor(Math.min(ay, by) - reach)), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by) + reach));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const t = clamp(((x - ax) * dx + (y - ay) * dy) / L2), px = ax + dx * t, py = ay + dy * t, d2 = (x - px) * (x - px) + (y - py) * (y - py);
        const e = r.h * Math.exp(-d2 / (2 * sg * sg)) * (0.78 + 0.5 * fbm(x / 6, y / 6, seed + 3, 3));
        if (e > ELEV[y * W + x]) ELEV[y * W + x] = e;
      }
    }
  }
  const elev = (x, y) => ELEV[clamp(Math.round(y), 0, H - 1) * W + clamp(Math.round(x), 0, W - 1)] + (fbm(x / 40, y / 40, seed + 4, 3) - 0.5) * 0.12;

  const g = new Array(W * H).fill("e");
  const put = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < W && y < H) g[y * W + x] = c; };
  const get = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? null : g[Math.round(y) * W + Math.round(x)]);
  // the kind of ground of every land pixel, for the trees and the towns
  const B = { SEA: 0, DESERT: 1, STEPPE: 2, GRASS: 3, FOREST: 4, TAIGA: 5, TUNDRA: 6, ICE: 7, JUNGLE: 8, ROCK: 9, FARM: 10, SAVANNA: 11, BEACH: 12 };
  const bio = new Uint8Array(W * H);

  /* ---------- the sea and the land ---------- */
  for (let y = 0; y < H; y++) {
    const lat = LAT[y], aT = Math.abs(lat);
    for (let x = 0; x < W; x++) {
      const i = y * W + x, nz = fbm(x / 13, y / 13, seed + 5), bz = bay(x, y);
      if (!land[i]) {
        const d = dSea[i] / 3, nb = fbm(x / 70, y / 70, seed + 41, 4), nb2 = fbm(x / 26, y / 26, seed + 42, 3);
        const tint = (1 - aT / 90) * 0.12; // warmer, lighter water towards the tropics
        const depth = clamp(Math.min(d, 34) / 42 + (nb - 0.5) * 0.34 + (nb2 - 0.5) * 0.14 - tint + 0.04, 0, 0.9);
        const lvl = clamp(Math.floor(depth * 5 + (bz - 0.5) * 0.95), 0, 4);
        let c = OC[lvl];
        // the swell: lines of light along a flow field that turns slowly, so no two places look alike
        const th = fbm(x / 110, y / 110, seed + 43, 2) * 6.2832, sw = Math.sin((x * Math.cos(th) + y * Math.sin(th)) * 0.9 + fbm(x / 14, y / 14, seed + 9) * 7);
        if (sw > 0.86 && lvl < 4) c = light(c); else if (sw < -0.9 && lvl > 0) c = dark(c);
        const sw2 = Math.sin(x * 0.17 - y * 0.6 + fbm(x / 20, y / 20, seed + 15) * 9); if (sw2 > 0.93 && lvl >= 1) c = light(c);
        if (d < 1.4) c = "f"; else if (d < 2.6 && bz < 0.55) c = "f"; else if (d < 7 && lvl > 1) c = "d";
        // the polar sea: pack ice, drifting floes
        if (lat > 70.5) { const ice = fbm(x / 34, y / 34, seed + 51, 4) + (lat - 70.5) / 34 + (d < 12 ? 0.1 : 0); if (ice > 1.0) { const lead = Math.sin(x * 0.37 + y * 0.83 + fbm(x / 22, y / 22, seed + 53) * 10), t2 = fbm(x / 6, y / 6, seed + 54); c = lead > 0.94 ? "e" : lead > 0.88 ? "f" : t2 > 0.6 ? "v" : t2 < 0.3 ? "u" : bz < 0.6 ? "w" : "v"; } else if (ice > 0.93) c = bz < 0.5 ? "f" : light(c); }
        else if (lat < -52) { const ice = fbm(x / 30, y / 30, seed + 52, 4) + (-52 - lat) / 6 + (d < 10 ? 0.1 : 0); if (ice > 0.95) { const t2 = fbm(x / 6, y / 6, seed + 55); c = t2 > 0.6 ? "v" : t2 < 0.3 ? "u" : bz < 0.6 ? "w" : "v"; } }
        g[i] = c; continue;
      }
      const lon = lonOf(x), di = dLand[i] / 3, e = elev(x, y), e2 = elev(x + 1.4, y + 1.4), slope = e - e2, gn = fbm(x / 8, y / 8, seed + 21);
      // climate: temperature falls with latitude and altitude; wetness is high at the equator and at mid-latitudes, low in the subtropical belt and in the middle of continents
      const T = clamp(1 - Math.pow(aT / 80, 1.6) + (fbm(x / 90, y / 90, seed + 8, 3) - 0.5) * 0.3, 0, 1) - Math.max(0, e - 0.1) * 0.6;
      let wet = 0.5 + 0.28 * Math.exp(-((lat / 12) ** 2)) - 0.28 * Math.exp(-(((aT - 27) / 9) ** 2)) + (fbm(x / 70, y / 70, seed + 7, 3) - 0.5) * 0.42 - clamp(di / 420) * 0.2;
      for (const [cx, cy, rx, ry] of DRY) wet -= ell(lon, lat, cx, cy, rx, ry) * 0.55;
      for (const [cx, cy, rx, ry] of WET) wet += ell(lon, lat, cx, cy, rx, ry) * 0.32;
      wet = clamp(wet);
      // ice cap and snow
      const greenland = ell(lon, lat, -41, 72, 15, 11), arctic = lat > 76.5 ? 1 : 0, iceland = ell(lon, lat, -18.5, 64.8, 2.4, 0.8);
      const capped = (greenland > 0.5 || iceland > 0.5 || (arctic && di > 3)) && di > 2.5 + nz * 3;
      if (capped) { const crack = Math.sin((x * 0.55 - y * 0.3) + fbm(x / 18, y / 18, seed + 61) * 8); bio[i] = B.ICE; g[i] = crack > 0.88 ? "e" : bz < 0.5 ? (gn > 0.5 ? "w" : "v") : (gn > 0.35 ? "w" : "v"); if (e > 0.4 && slope < -0.05) g[i] = "u"; continue; }
      // the beach: sand in the warm, bare rock and shingle in the cold
      if (di < 1.5 + nz * 2.5) { bio[i] = B.BEACH; g[i] = aT > 62 ? (di < 1.5 ? "v" : "u") : di < 1.5 ? "j" : di < 2.7 ? "i" : "h"; continue; }
      let c;
      if (e > 0.28) {
        const s = slope * 9 + (bz - 0.5) * 0.7, snow = e > 0.86 - (aT > 55 ? 0.12 : 0) - (aT > 66 ? 0.15 : 0); bio[i] = B.ROCK;
        c = snow ? (s > 0.1 ? "w" : s > -0.35 ? "v" : "u") : (s > 0.6 ? "v" : s > 0 ? "u" : s > -0.5 ? "t" : "s");
        if (!snow && e < 0.42 && bz < 0.5) c = T > 0.35 ? (gn > 0.5 ? "m" : "l") : "u";
      } else if (T < 0.14) { bio[i] = B.TUNDRA; c = gn > 0.6 ? "u" : gn > 0.35 ? "v" : (bz < 0.5 ? "w" : "v"); }
      else if (T < 0.3) { bio[i] = B.TUNDRA; c = gn > 0.72 ? "u" : gn > 0.4 ? "o" : "n"; if (bz > 0.9) c = "v"; }
      else if (T < 0.5 && wet > 0.34) { bio[i] = B.TAIGA; c = gn > 0.62 ? "n" : gn > 0.3 ? "m" : "l"; if (bz > 0.9) c = "o"; }
      else if (wet < 0.26 && T > 0.4) { bio[i] = B.DESERT; const dune = Math.sin(x * 0.5 + y * 0.28 + fbm(x / 25, y / 25, seed + 62) * 9); c = e > 0.12 ? (gn > 0.5 ? "g" : "h") : gn > 0.64 ? "h" : dune > 0.62 ? "j" : bz < 0.45 ? "i" : "j"; if (T > 0.8 && gn < 0.2) c = "h"; }
      else if (wet < 0.4) { bio[i] = B.STEPPE; c = bz < 0.55 ? (gn > 0.5 ? "o" : "i") : gn > 0.6 ? "h" : "i"; if (T > 0.7) bio[i] = B.SAVANNA; }
      else if (wet < 0.58) { bio[i] = T > 0.7 ? B.SAVANNA : B.GRASS; c = bz < 0.6 ? (gn > 0.5 ? "o" : "n") : gn > 0.55 ? "i" : "o"; if (T > 0.7 && gn > 0.55) c = "i"; }
      else if (T > 0.72 && wet > 0.66) { bio[i] = B.JUNGLE; c = gn > 0.62 ? "m" : gn > 0.3 ? "l" : "k"; if (bz > 0.9) c = "n"; }
      else { bio[i] = B.FOREST; c = gn > 0.62 ? "o" : gn > 0.38 ? "n" : "m"; if (bz > 0.93) c = "l"; }
      g[i] = c;
    }
  }

  /* ---------- lakes ---------- */
  for (const [lon, lat, rx, ry, rot] of LAKES) {
    if (rx < 0.05) continue;
    const [cx, cy] = ll(lon, lat), a = (rot * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), rxp = (rx * 111.1) / K, ryp = (ry * 111.1 * 1.0) / K / Math.cos((lat * Math.PI) / 180) ** 0 / 1.0, reach = Math.ceil(Math.max(rxp, ryp) * 1.4 + 3);
    for (let y = Math.floor(cy - reach); y <= Math.ceil(cy + reach); y++) for (let x = Math.floor(cx - reach); x <= Math.ceil(cx + reach); x++) {
      if (x < 0 || y < 0 || x >= W || y >= H || !land[y * W + x]) continue;
      const dx = x - cx, dy = y - cy, u = (dx * ca + dy * sa) / rxp, v = (-dx * sa + dy * ca) / ryp, d = Math.hypot(u, v) + (fbm(x / 5, y / 5, seed + 70, 2) - 0.5) * 0.28;
      if (d > 1) continue;
      const bz = bay(x, y); g[y * W + x] = d > 0.86 ? "f" : d > 0.6 ? (bz < 0.6 ? "e" : "d") : (bz < 0.5 ? "d" : "c"); bio[y * W + x] = B.SEA;
    }
  }

  /* ---------- rivers ---------- */
  const catmull = (pts, n = 14) => { const out = []; for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)]; for (let t = 0; t < 1; t += 1 / n) { const t2 = t * t, t3 = t2 * t; out.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3))); } } return out; };
  RIVERS.forEach((r, ri) => {
    const pts = catmull(r.map(([a, b]) => ll(a, b)), 60);
    pts.forEach(([x, y], k) => {
      const w = 0.9 + (k / pts.length) * 1.3;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const d = Math.hypot(dx, dy), px = Math.round(x + dx + (fbm(k * 0.2, ri, seed) - 0.5) * 2), py = Math.round(y + dy);
        if (px < 0 || py < 0 || px >= W || py >= H || !land[py * W + px]) continue;
        if (d <= w) { put(px, py, d > w - 0.8 ? "e" : k % 5 === 0 ? "f" : "d"); bio[py * W + px] = bio[py * W + px] === B.DESERT ? B.DESERT : bio[py * W + px]; }
        else if (d <= w + 0.9 && bio[py * W + px] !== B.ICE && bio[py * W + px] !== B.DESERT) put(px, py, bio[py * W + px] === B.GRASS || bio[py * W + px] === B.FARM || bio[py * W + px] === B.SAVANNA ? "n" : g[py * W + px]);
      }
    });
  });

  /* ---------- fields ---------- */
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!land[i] || dLand[i] / 3 < 6) continue;
    const b = bio[i]; if (b !== B.GRASS && b !== B.FOREST && b !== B.STEPPE && b !== B.SAVANNA) continue;
    const lat = LAT[y]; if (Math.abs(lat) > 58 || elev(x, y) > 0.2) continue;
    const f = fbm(x / 30, y / 30, seed + 71); if (f < 0.56) continue;
    const row = ((y + Math.floor(fbm(x / 16, y / 16, seed + 73, 2) * 9)) >> 1) % 4, kind = fbm(x / 60, y / 60, seed + 72), cur = g[i]; if (!"nomlihj".includes(cur)) continue;
    bio[i] = B.FARM; g[i] = kind > 0.55 ? (row < 2 ? "A" : "i") : kind > 0.3 ? (row % 2 ? "n" : "o") : (row % 2 ? "r" : "h");
  }

  /* ---------- the graticule: a fine dotted line every 10 degrees over the water (a nautical chart's grid), heavier at the equator ---------- */
  const lonLines = [], latRows = [];
  for (let lo = -170; lo <= 190; lo += 10) lonLines.push(Math.round(ll(lo > 180 ? lo - 360 : lo, 0)[0] + 0.0));
  for (let la = -50; la <= 80; la += 10) latRows.push([Math.round(ll(0, la)[1]), la]);
  const eqY = Math.round(ll(0, 0)[1]);
  for (const x of lonLines) for (let y = 0; y < H; y++) { if (x < 0 || x >= W) continue; const i = y * W + x; if (!land[i] && dSea[i] > 6 && (y & 3) < 2 && !"wvf".includes(g[i])) g[i] = light(light(g[i])); }
  for (const [y, la] of latRows) { if (y < 0 || y >= H) continue; for (let x = 0; x < W; x++) { const i = y * W + x; const heavy = la === 0; if (!land[i] && dSea[i] > 6 && ((x & 3) < (heavy ? 3 : 2)) && !"wvf".includes(g[i])) g[i] = light(light(g[i])); } }
  void eqY;

  /* ---------- sprites ---------- */
  const occ = new Uint8Array(W * H), sprites = [];
  const freeOn = (x, y, r, wantLand) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const px = Math.round(x + dx), py = Math.round(y + dy); if (px < 0 || py < 0 || px >= W || py >= H || occ[py * W + px] || (!!land[py * W + px] !== wantLand)) return false; } return true; };
  const free = (x, y, r) => freeOn(x, y, r, true);
  const claim = (x, y, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const px = Math.round(x + dx), py = Math.round(y + dy); if (px >= 0 && py >= 0 && px < W && py < H) occ[py * W + px] = 1; } };
  const SH = (x, y) => { const c = get(x, y); if (c) put(x, y, dark(c)); };
  function tree(x, y, r, pine, jungle) { sprites.push({ y: y + r, layer: 0, draw() { for (let dy = 0; dy < r; dy++) for (let dx = -r; dx <= r; dx++) if ((dx * dx) / (r * r) + (dy * dy) / ((r * 0.5) ** 2) <= 1) SH(x + 2 + dx, y + r - 1 + dy * 0.5);
    put(x, y + r - 1, "q"); put(x, y + r, "p");
    const cells = [];
    if (pine) { for (let ty = 0; ty < r * 2 + 2; ty++) { const half = Math.round(0.4 + (ty / (r * 2 + 2)) * (r - 0.6)); for (let dx = -half; dx <= half; dx++) cells.push([dx, ty - r * 2 + r, -dx / (half + 1) * 0.7 - 0.2 + (h2(dx + x, ty + y, 3) - 0.5) * 0.4]); } }
    else { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const lump = (fbm((x + dx) / 2.2, (y + dy) / 2.2, seed + 13, 2) - 0.5) * 0.55, d = Math.hypot(dx / r, dy / (r * 0.9)) + lump; if (d < 1) cells.push([dx, dy - 1, -dx / r * 0.55 - dy / r * 0.75 + (h2(x + dx, y + dy, 4) - 0.5) * 0.5]); } }
    const set = new Set(cells.map((c) => c[0] + "," + c[1]));
    for (const [dx, dy, lit] of cells) { const edge = !set.has(dx + 1 + "," + dy) || !set.has(dx - 1 + "," + dy) || !set.has(dx + "," + (dy + 1)) || !set.has(dx + "," + (dy - 1)); put(x + dx, y + dy, edge ? "k" : jungle ? (lit > 0.3 ? "n" : lit > -0.3 ? "m" : "l") : lit > 0.45 ? "o" : lit > 0 ? "n" : lit > -0.45 ? "m" : "l"); } } }); }
  function palm(x, y) { sprites.push({ y: y + 3, layer: 0, draw() { put(x, y + 3, "q"); put(x, y + 2, "r"); put(x, y + 1, "q"); put(x, y, "r"); for (const [dx, dy, c] of [[-3, 0, "m"], [-2, -1, "n"], [-1, -2, "n"], [0, -2, "o"], [1, -2, "n"], [2, -1, "n"], [3, 0, "m"], [-2, 0, "l"], [2, 0, "l"]]) put(x + dx, y + dy, c); } }); }
  function cactus(x, y) { sprites.push({ y: y + 4, layer: 0, draw() { for (let k = 0; k < 5; k++) put(x, y + k, k % 2 ? "n" : "m"); put(x - 1, y + 1, "m"); put(x - 1, y, "n"); put(x + 1, y + 2, "m"); put(x + 1, y + 1, "n"); put(x, y - 1, "o"); } }); }
  function house(x, y, w = 9, h = 10, roof = ["z", "y", "x"], wall = ["B", "C"]) { sprites.push({ y: y + 2, layer: 0, draw() { for (let i = 1; i < w + 3; i++) SH(x + i, y + 1); const rh = Math.round(h * 0.45);
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) { const px = x + dx, py = y - h + dy; if (dy < rh) { const inset = Math.max(0, rh - 1 - dy); if (dx < inset || dx > w - 1 - inset) continue; put(px, py, dx === 0 || dx === w - 1 || dy === 0 ? roof[2] : dy < rh / 2 ? roof[0] : roof[1]); } else put(px, py, dx === 0 || dx === w - 1 || dy === h - 1 ? "p" : dx < w / 2 ? wall[0] : wall[1]); }
    put(x + 2, y - 4, "d"); put(x + w - 3, y - 4, "d"); put(x + (w >> 1), y - 2, "q"); } }); }
  const blit = (s, ax, ay, layer = 2, onSea = false) => { sprites.push({ y: ay, layer, draw() { const ox = Math.round(ax - s.w / 2), oy = Math.round(ay - s.h); for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) { const c = s.g[j * s.w + i]; if (c !== ".") put(ox + i, oy + j, c); } } }); claim(ax, ay - s.h / 2, Math.ceil(Math.max(s.w, onSea ? 0 : s.h) / 2)); return s; };

  // towns: clusters of houses around the real coordinates
  const roofs = [["z", "y", "x"], ["y", "x", "p"], ["t", "s", "s"], ["A", "z", "y"]], walls = [["B", "C"], ["w", "v"], ["i", "h"]];
  const landmarkBoxes = LMK.map(([id, , lon, lat, dx, dy]) => { const s = soften(LANDMARKS[id]()), [x, y] = ll(lon, lat); return { id, s, x: x + dx, y: y + dy }; });
  for (const { s, x, y } of landmarkBoxes) claim(x, y - s.h / 2, Math.ceil(Math.max(s.w, s.h) / 2) + 2); // keep the towns' houses off the landmarks
  CITIES.forEach(([, lon, lat, cnt]) => { const [cx, cy] = ll(lon, lat); let placed = 0;
    for (let k = 0; k < cnt * 30 && placed < cnt * 2; k++) { const a = R() * 6.2832, d = Math.sqrt(R()) * (6 + cnt * 1.2), x = Math.round(cx + Math.cos(a) * d * 1.3), y = Math.round(cy + Math.sin(a) * d); if (!free(x + 4, y - 4, 5)) continue; claim(x + 4, y - 4, 5); house(x, y, 8 + Math.floor(R() * 3), 9 + Math.floor(R() * 3), roofs[Math.floor(R() * 4)], walls[Math.floor(R() * 3)]); placed++; } });

  // trees and cacti by ground
  const attempts = Math.round(W * H * 0.06);
  for (let k = 0; k < attempts; k++) {
    const x = Math.floor(R() * W), y = Math.floor(R() * H), i = y * W + x; if (!land[i]) continue;
    const b = bio[i], lat = LAT[y], di = dLand[i] / 3; if (di < 3 || (b !== B.FOREST && b !== B.TAIGA && b !== B.JUNGLE && b !== B.SAVANNA && b !== B.DESERT && b !== B.GRASS && b !== B.STEPPE)) continue;
    const dens = b === B.JUNGLE ? 0.5 : b === B.TAIGA ? 0.42 : b === B.FOREST ? 0.34 : b === B.SAVANNA ? 0.07 : b === B.GRASS ? 0.06 : b === B.STEPPE ? 0.03 : 0.012;
    const patch = clamp(0.6 + (fbm(x / 22, y / 22, seed + 31) - 0.5) * 1.4, 0.1, 1);
    if (R() > dens * patch) continue;
    if (b === B.DESERT) { if (lat > 18 && lat < 45 && free(x, y + 2, 2)) { claim(x, y + 2, 2); if (fbm(x / 9, y / 9, 7) > 0.5) cactus(x, y); else palm(x, y); } continue; }
    if (b === B.SAVANNA || b === B.GRASS || b === B.STEPPE) { if (free(x, y + 2, 3)) { claim(x, y + 2, 3); if (Math.abs(lat) < 25 && b === B.SAVANNA) tree(x, y, 3, false, false); else tree(x, y, 3, false, false); } continue; }
    const r = b === B.JUNGLE ? 4 + Math.floor(R() * 2) : 3 + Math.floor(R() * 2), pine = b === B.TAIGA || (R() < 0.18 && lat > 40);
    if (!free(x, y + 2, r - 1)) continue; claim(x, y + 2, r - 1); tree(x, y, pine ? 3 : r, pine, b === B.JUNGLE);
  }

  // at sea: ships, whales, icebergs, a sea serpent, atolls and two compass roses, on a jittered grid so they are spread out and never on a coast
  const seaItems = [];
  const CELL = 70;
  for (let cy = 0; cy < H; cy += CELL) for (let cx = 0; cx < W; cx += CELL) {
    const x = Math.round(cx + 10 + R() * (CELL - 20)), y = Math.round(cy + 10 + R() * (CELL - 20)); if (x >= W - 20 || y >= H - 12) continue;
    const lat = LAT[y], lon = lonOf(x), kind = R(); let spr = null;
    if (lat > 72 || lat < -50) spr = kind < 0.7 ? (kind < 0.35 ? S.ICEBERG() : S.ICEBERG2()) : null;
    else if (kind < 0.30) spr = S.SHIP(); else if (kind < 0.44) spr = S.SHIP2(); else if (kind < 0.62) spr = S.WHALE(); else if (kind < 0.66 && Math.abs(lat) < 40) spr = S.SERPENT(); else if (kind < 0.76 && Math.abs(lat) < 28 && Math.abs(lon + 150) < 45) spr = S.ATOLL(); else if (kind < 0.8 && Math.abs(lat) < 25) spr = S.PALM_ISLE();
    if (!spr) continue;
    seaItems.push({ spr, x, y });
  }
  const roses = [["ne", -42, 14, 30], ["sp", -138, -28, 34]].map(([, lon, lat, r]) => { const [x, y] = ll(lon, lat); return { spr: S.compass(r), x, y: y + r }; });
  for (const it of [...roses, ...seaItems]) { const r = Math.ceil(Math.max(it.spr.w, it.spr.h) / 2) + 2; if (!freeOn(it.x, it.y - it.spr.h / 2, r, false)) continue; blit(it.spr, it.x, it.y, 1, true); }

  // the landmarks last, so that nothing covers them
  for (const { s, x, y } of landmarkBoxes) blit(s, x, y);

  for (const layer of [0, 1, 2]) sprites.filter((s) => s.layer === layer).sort((a, b) => a.y - b.y).forEach((s) => s.draw());
  return { W, H, g, seed, pos: Object.fromEntries(landmarkBoxes.map(({ id, x, y }, i) => [LMK[i][1], [x, y]])) };
}
