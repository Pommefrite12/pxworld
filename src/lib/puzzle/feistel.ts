import { createHash } from "node:crypto";

/**
 * A keyed permutation of the integers 0 … size−1, computed in O(1) with nothing stored: a Feistel network (6 rounds, MD5 as the round function)
 * on the smallest even number of bits that holds `size`, walked until the result falls inside the range ("cycle walking").
 *
 * What the game does with it (see docs/PUZZLE/CONCEPTION.md):
 *   - `P` maps a slot to the id of the piece that BELONGS there. Ids look random; whoever has no key cannot tell where a piece belongs.
 *   - `S` shuffles the slots for the starting position.
 * The same function, with the same arithmetic, exists in PostgreSQL (`puzzle_perm`, migration 31): the database decides whether a piece is at
 * its place, and `tests/db/puzzle-perm.test.ts` checks that both give the same numbers.
 *
 * Honest about its strength: this keeps the answer out of the browser and out of the data the browser receives; it is not a cipher that resists
 * an attacker who has the key. The key never leaves the server and the database.
 */
export interface Perm {
  readonly size: number;
  forward(x: number): number;
  inverse(y: number): number;
}

const ROUNDS = 6;

export function makePerm(key: string, size: number): Perm {
  if (!Number.isSafeInteger(size) || size < 1 || size > 2 ** 32) throw new RangeError("size must be an integer between 1 and 2^32");
  let bits = 2; while (2 ** bits < size) bits += 2;       // an even number of bits, at least 2
  const half = bits / 2, mod = 2 ** half;
  const F = (r: number, v: number): number => createHash("md5").update(`${key}:${r}:${v}`).digest().readUInt32BE(0) % mod;
  const enc = (x: number): number => {
    let L = Math.floor(x / mod), R = x % mod;
    for (let r = 0; r < ROUNDS; r++) { const nr = (L ^ F(r, R)) >>> 0; L = R; R = nr % mod; }
    return L * mod + R;
  };
  const dec = (y: number): number => {
    let L = Math.floor(y / mod), R = y % mod;
    for (let r = ROUNDS - 1; r >= 0; r--) { const nl = (R ^ F(r, L)) >>> 0; R = L; L = nl % mod; }
    return L * mod + R;
  };
  const check = (v: number) => { if (!Number.isInteger(v) || v < 0 || v >= size) throw new RangeError("out of range"); };
  return {
    size,
    forward(x) { check(x); let v = x; do { v = enc(v); } while (v >= size); return v; },
    inverse(y) { check(y); let v = y; do { v = dec(v); } while (v >= size); return v; },
  };
}
