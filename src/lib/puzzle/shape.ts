import { hash2 } from "./hash";

/**
 * The shape of a piece: a square with, on each side, either a flat edge (the border of the puzzle), a TAB (a knob that sticks out) or a BLANK (the same
 * knob, hollowed). Both pieces on either side of an edge share ONE curve, so they interlock exactly. The curve is a classic jigsaw knob (neck + round
 * head) made of three cubic Bézier segments; each edge has its own small offsets, drawn from a hash of its place, so no two edges look alike.
 *
 * A piece's shape travels as a 24-character code: four edges (top, right, bottom, left) of six hex digits each — a side/flat flag, then five offsets
 * quantised to 4 bits. The browser never learns where a piece belongs: it receives the code, which only says what the piece looks like.
 * Pure and dependency-free: the browser draws with it, the server cuts the sprites with it, the tests check it.
 */
export const TAB = 0.1;       // knob size, as a fraction of the side (the head reaches ≈ 0.25 out of the square)
export const JITTER = 0.045;  // how much an edge may move its knob around
export const OVERHANG = 3 * TAB + JITTER; // how far the knob's control points can reach out of the square (the curve itself stays inside), as a fraction of the side

export type EdgeKind = "H" | "V";
/** An edge as it is shared: `s` = +1 the knob is on the first piece (it sticks out towards the second), −1 it is on the second, 0 = flat. */
export interface Edge { s: -1 | 0 | 1; a: number; b: number; c: number; d: number; e: number }

const q = (v: number): number => Math.max(0, Math.min(15, Math.round(((v / JITTER) + 1) / 2 * 15)));
const dq = (k: number): number => ((k / 15) * 2 - 1) * JITTER;

/** The code of the edge between (c, r) and its right neighbour (`V`) or the one below (`H`); `exists = false` for the border of the puzzle. */
export function edgeCode(kind: EdgeKind, c: number, r: number, exists = true): string {
  if (!exists) return "0" + "88888";
  const k = kind === "V" ? 11 : 23, u = (n: number) => q((hash2(c, r, k + n) - 0.5) * 2 * JITTER);
  return (hash2(c, r, k) > 0.5 ? "1" : "2") + [1, 2, 3, 4, 5].map((n) => u(n).toString(16)).join("");
}
export function parseEdge(code: string): Edge {
  const s = code[0] === "1" ? 1 : code[0] === "2" ? -1 : 0;
  const p = [1, 2, 3, 4, 5].map((i) => dq(parseInt(code[i]!, 16)));
  return { s, a: p[0]!, b: p[1]!, c: p[2]!, d: p[3]!, e: p[4]! };
}

/** The 24-character shape code of the piece whose home is column `c`, row `r` of a `pw × ph` grid. */
export function shapeOf(c: number, r: number, pw: number, ph: number): string {
  return edgeCode("H", c, r - 1, r > 0) + edgeCode("V", c, r, c < pw - 1) + edgeCode("H", c, r, r < ph - 1) + edgeCode("V", c - 1, r, c > 0);
}
export const SHAPE_RE = /^([012][0-9a-f]{5}){4}$/;
export function parseShape(code: string): [Edge, Edge, Edge, Edge] {
  if (!SHAPE_RE.test(code)) throw new RangeError("bad shape code");
  return [0, 1, 2, 3].map((i) => parseEdge(code.slice(i * 6, i * 6 + 6))) as [Edge, Edge, Edge, Edge];
}

/** The ten points of a knob along an edge: (l = distance along the edge in 0…1, w = distance out of it), start, three Béziers, end. */
export function knob(e: Edge): [number, number][] {
  const t = TAB;
  return [[0, 0], [0.2, e.a], [0.5 + e.b + e.d, -t + e.c], [0.5 - t + e.b, t + e.c], [0.5 - 2 * t + e.b - e.d, 3 * t + e.c], [0.5 + 2 * t + e.b - e.d, 3 * t + e.c], [0.5 + t + e.b, t + e.c], [0.5 + e.b + e.d, -t + e.c], [0.8, e.e], [1, 0]];
}

export type Side = 0 | 1 | 2 | 3; // top, right, bottom, left
/** The ten points of one side of a piece in the piece's own frame (the square is (0,0)–(1,1)), in the order the outline is walked (clockwise). */
export function sidePoints(edge: Edge, side: Side): [number, number][] {
  const pts = knob(edge);
  switch (side) {
    case 0: return pts.map(([l, w]): [number, number] => [l, edge.s * w]);                 // top, left → right
    case 1: return pts.map(([l, w]): [number, number] => [1 + edge.s * w, l]);             // right, top → bottom
    case 2: return pts.map(([l, w]): [number, number] => [l, 1 + edge.s * w]).reverse();   // bottom, right → left
    default: return pts.map(([l, w]): [number, number] => [edge.s * w, l]).reverse();      // left, bottom → top
  }
}

export type Seg = ["M", number, number] | ["L", number, number] | ["C", number, number, number, number, number, number] | ["Z"];
/** The whole outline of a piece, in the unit square, as path segments. */
export function outline(code: string): Seg[] {
  const edges = parseShape(code), segs: Seg[] = [["M", 0, 0]];
  const corners: [number, number][] = [[1, 0], [1, 1], [0, 1], [0, 0]];
  edges.forEach((e, i) => {
    if (e.s === 0) { segs.push(["L", corners[i]![0], corners[i]![1]]); return; }
    const p = sidePoints(e, i as Side);
    for (let k = 1; k + 2 < p.length; k += 3) segs.push(["C", p[k]![0], p[k]![1], p[k + 1]![0], p[k + 1]![1], p[k + 2]![0], p[k + 2]![1]]);
  });
  segs.push(["Z"]);
  return segs;
}
/** The outline as an SVG path `d`, scaled by `u` and moved by (ox, oy). */
export function svgPath(code: string, u: number, ox = 0, oy = 0): string {
  const f = (v: number, o: number) => (o + v * u).toFixed(3);
  return outline(code).map((s) => s[0] === "Z" ? "Z" : s[0] === "M" || s[0] === "L" ? `${s[0]}${f(s[1], ox)} ${f(s[2], oy)}` : `C${f(s[1], ox)} ${f(s[2], oy)} ${f(s[3], ox)} ${f(s[4], oy)} ${f(s[5], ox)} ${f(s[6], oy)}`).join(" ");
}
