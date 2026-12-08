import { createHash } from "node:crypto";
import type { EdgeKind } from "./shape";

/**
 * The shape codes of the pieces (see shape.ts for what a code means). SERVER ONLY.
 *
 * Every edge of the puzzle has its own small random offsets, taken from a digest of the puzzle's secret seed and the edge's place. Two consequences:
 *   - the browser, which never has the seed, cannot compute the shape of a place, so a shape does not tell where a piece belongs;
 *   - both pieces on either side of an edge get the very same code (with the tab on one and the blank on the other), so they interlock.
 * What a shape does give away, like in any real jigsaw, is which pieces fit together side by side; that is part of the game.
 */
const flat = "088888";

/** The code of the edge between (c, r) and its right neighbour (`V`) or the one below (`H`). */
export function edgeCode(key: string, kind: EdgeKind, c: number, r: number): string {
  const d = createHash("md5").update(`${key}:E:${kind}:${c}:${r}`).digest();
  // byte 0: which side the knob is on; bytes 1…5: the five offsets, 4 bits each (the high nibble)
  return (d[0]! >= 128 ? "1" : "2") + [1, 2, 3, 4, 5].map((i) => (d[i]! >> 4).toString(16)).join("");
}

/** The 24-character shape code of the piece whose home is column `c`, row `r` of a `pw × ph` grid (flat on the border of the puzzle). */
export function shapeOf(key: string, c: number, r: number, pw: number, ph: number): string {
  return (r > 0 ? edgeCode(key, "H", c, r - 1) : flat) + (c < pw - 1 ? edgeCode(key, "V", c, r) : flat) + (r < ph - 1 ? edgeCode(key, "H", c, r) : flat) + (c > 0 ? edgeCode(key, "V", c - 1, r) : flat);
}
