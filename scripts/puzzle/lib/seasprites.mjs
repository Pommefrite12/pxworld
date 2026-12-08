/* Small pixel-art sprites for the sea of the world map: sailing ships, whales, a sea serpent, icebergs, a compass rose. Same palette (core.mjs), same light
   (top left). '.' is transparent. They exist so that no stretch of open ocean is a flat blue: every handful of pieces holds something to recognise. */
import { Spr } from "./landmarks.mjs";

const fromRows = (rows) => { const s = new Spr(rows[0].length, rows.length); rows.forEach((r, y) => { if (r.length !== s.w) throw new Error(`sprite row ${y} is ${r.length} wide, expected ${s.w}`); [...r].forEach((c, x) => s.px(x, y, c === "." ? null : c)); }); return s; };

export const SHIP = () => fromRows([
  ".......yy.......",
  ".......p........",
  "......wp........",
  ".....wwp.wvv....",
  "....wwwpwwwvv...",
  "...wwwwpwwwwv...",
  "...wwwwpwwwvv...",
  "..vwwwwpwwvvv...",
  "...vvvvpvvvv....",
  "........p.......",
  ".ppppppppppppp..",
  "..qqqqqqqqqqqp..",
  "...rqqqqqqqqp...",
  "....pppppppp....",
]);
export const SHIP2 = () => fromRows([
  "......y.........",
  "......p.........",
  "....wwpwww......",
  "...wwwpwwwv.....",
  "...wwwpwwvv.....",
  "....vvpvvv......",
  "......p.........",
  ".pppppppppppp...",
  "..rqqqqqqqqp....",
  "...pppppppp.....",
]);
export const WHALE = () => fromRows([
  "..........w..w........",
  "...........ww.........",
  ".....sssss...w........",
  "...sstttttss..........",
  "..stttttttttss....s...",
  ".sttttttttttttsss.ss..",
  ".stvvvvvvvtttttttts.s.",
  "..sstvvvvvttttttttss..",
  "....sssssssssssss.....",
]);
export const SERPENT = () => fromRows([
  "..............lll...........",
  ".............lmmml..........",
  "............lmnnmml.........",
  "..lll.......lmwnnml.........",
  ".lmmml......lmnnmml.....lll.",
  ".lmnnml.....lmmmmml....lmmml",
  "lmnnnnml...llmmmmll...lmnnml",
  "lmnnnnmllllmm.llll.lllmnnnml",
  "wlmmmmmmmmmml.....lmmmmmmmml",
  "ewwlllllllll.......lllllllww",
]);
export const ICEBERG = () => fromRows([
  "......ww.......",
  ".....wwwv......",
  "...wwwwwvv.....",
  "..wwwwwwvvv....",
  ".wwwwwwwvvvv...",
  "wwwwwwwvvvvvv..",
  "eeevvvvvvuuueee",
  "..eevvvuuuue...",
  "....eeuuuee....",
]);
export const ICEBERG2 = () => fromRows([
  "....w....",
  "...www...",
  "..wwwwv..",
  ".wwwwvvv.",
  "wwwwvvvvu",
  "eevvvvuee",
  "..eeuee..",
]);
export const ATOLL = () => fromRows([
  "...fffff...",
  "..ffnnnff..",
  ".ffnonnnff.",
  ".fnnnmnnnf.",
  ".ffnnnnnff.",
  "..fffffff..",
]);
export const PALM_ISLE = () => fromRows([
  "....nnn.....",
  "...nonnnn...",
  "....nnnn....",
  ".....q......",
  ".....q......",
  "..jjjqjjjj..",
  ".jijjjjjjij.",
  "..jjjjjjjj..",
]);

/** A compass rose of radius r: four long points, four short ones, a ring, light on the upper left half of every point. */
export function compass(r) {
  const s = new Spr(2 * r + 1, 2 * r + 1), c = r;
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    const d = Math.hypot(x, y), a = Math.atan2(y, x);
    const ring = Math.abs(d - r * 0.62) < 0.8 || Math.abs(d - r * 0.55) < 0.5;
    // the points: |sin(4a)| big near the 4 axes (long), |sin(4(a - 45°))| near the diagonals (short)
    const axis = Math.abs(Math.cos(2 * a)) ** 6, diag = Math.abs(Math.sin(2 * a)) ** 6;
    const long = d <= r * (0.18 + 0.82 * axis), short = d <= r * (0.12 + 0.46 * diag);
    if (long || short) { const lit = (x + y) < 0 ? 1 : 0; s.px(c + x, c + y, d < r * 0.12 ? "A" : lit ? "w" : "u"); }
    else if (ring) s.px(c + x, c + y, "v");
  }
  return s.outline("s");
}
