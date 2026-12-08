import { describe, expect, it } from "vitest";
import { makePerm } from "@/lib/puzzle/feistel";
import { chunkCount, chunkOfSlot, chunkSlots, makeBoard, slotCount } from "@/lib/puzzle/config";

describe("the keyed permutation", () => {
  it.each([1, 2, 3, 7, 100, 1000, 7600, 4096])("is a bijection of 0..%i-1, and its inverse undoes it", (size) => {
    const p = makePerm("a-key", size), seen = new Set<number>();
    for (let x = 0; x < size; x++) { const y = p.forward(x); expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThan(size); seen.add(y); expect(p.inverse(y)).toBe(x); }
    expect(seen.size).toBe(size);
  });

  it("depends on the key, and is the same for the same key", () => {
    const a = makePerm("one", 5000), b = makePerm("one", 5000), c = makePerm("two", 5000);
    let diff = 0;
    for (let x = 0; x < 5000; x++) { expect(a.forward(x)).toBe(b.forward(x)); if (a.forward(x) !== c.forward(x)) diff++; }
    expect(diff).toBeGreaterThan(4900);
  });

  it("does not keep neighbours together (no visible pattern)", () => {
    const p = makePerm("k", 10000);
    let near = 0;
    for (let x = 0; x < 9999; x++) if (Math.abs(p.forward(x) - p.forward(x + 1)) < 100) near++;
    expect(near).toBeLessThan(300); // two random numbers are within 100 of each other about 2 % of the time
  });

  it("refuses what is out of range", () => {
    const p = makePerm("k", 10);
    expect(() => p.forward(10)).toThrow();
    expect(() => p.inverse(-1)).toThrow();
    expect(() => makePerm("k", 0)).toThrow();
  });
});

describe("a puzzle's board", () => {
  const params = { pw: 40, ph: 30, n: 16, chunk: 16, seed: "test-seed" };
  const board = makeBoard(params), m = slotCount(params);

  it("starts with every slot holding some piece, each piece exactly once, and none at the place where it belongs", () => {
    const seen = new Set<number>();
    for (let s = 0; s < m; s++) {
      const piece = board.initialPiece(s);
      seen.add(piece);
      expect(piece).not.toBe(board.pieceFor(s)); // not placed at launch
      expect(board.homeOf(board.pieceFor(s))).toBe(s);
    }
    expect(seen.size).toBe(m);
  });

  it("hides where a piece belongs: ids carry no order", () => {
    let ordered = 0;
    for (let s = 0; s < m - 1; s++) if (board.pieceFor(s + 1) === board.pieceFor(s) + 1) ordered++;
    expect(ordered).toBeLessThan(5);
  });

  it("cuts the grid into chunks, and finds every slot's chunk and place in it", () => {
    expect(chunkCount(params)).toBe(3 * 2);
    const all = new Set<number>();
    for (let id = 0; id < chunkCount(params); id++) {
      const slots = chunkSlots(params, id);
      expect(slots).toHaveLength(256);
      slots.forEach((s, i) => { if (s === null) return; all.add(s); expect(chunkOfSlot(params, s)).toEqual({ id, index: i }); });
    }
    expect(all.size).toBe(m);
  });
});
