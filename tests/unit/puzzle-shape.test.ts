import { describe, expect, it } from "vitest";
import { OVERHANG, SHAPE_RE, outline, parseShape, sidePoints, svgPath } from "@/lib/puzzle/shape";
import { shapeOf as keyedShapeOf } from "@/lib/puzzle/shape-code";

const PW = 7, PH = 5;
const shapeOf = (c: number, r: number, pw: number, ph: number, key = "a-secret") => keyedShapeOf(key, c, r, pw, ph);

describe("the shape of a puzzle piece", () => {
  it("is a 24-character code, the same every time", () => {
    const a = shapeOf(3, 2, PW, PH);
    expect(a).toMatch(SHAPE_RE);
    expect(shapeOf(3, 2, PW, PH)).toBe(a);
    expect(shapeOf(4, 2, PW, PH)).not.toBe(a);
  });

  it("depends on the secret: without the key the shape of a place cannot be worked out, so a shape does not say where its piece belongs", () => {
    let same = 0;
    for (let r = 0; r < 20; r++) for (let c = 0; c < 20; c++) if (shapeOf(c, r, 21, 21, "one") === shapeOf(c, r, 21, 21, "two")) same++;
    expect(same).toBeLessThan(3);
    // and inside one puzzle, almost every piece has a shape of its own (21 bits per edge)
    const all = new Set<string>();
    for (let r = 0; r < 40; r++) for (let c = 0; c < 40; c++) all.add(shapeOf(c, r, 41, 41));
    expect(all.size).toBe(1600);
  });

  it("is flat on the border of the puzzle, and nowhere else", () => {
    const flat = (code: string) => parseShape(code).map((e) => e.s === 0);
    expect(flat(shapeOf(0, 0, PW, PH))).toEqual([true, false, false, true]);                 // top-left corner
    expect(flat(shapeOf(PW - 1, PH - 1, PW, PH))).toEqual([false, true, true, false]);       // bottom-right corner
    expect(flat(shapeOf(3, 2, PW, PH))).toEqual([false, false, false, false]);               // inside
    expect(flat(shapeOf(3, 0, PW, PH))).toEqual([true, false, false, false]);                // top side
  });

  it("interlocks: the two pieces on either side of an edge share the same curve, one with the tab and the other with the blank", () => {
    for (let r = 0; r < PH; r++) for (let c = 0; c < PW; c++) {
      const here = parseShape(shapeOf(c, r, PW, PH));
      if (c < PW - 1) {
        const right = parseShape(shapeOf(c + 1, r, PW, PH));
        expect(here[1]).toEqual(right[3]);                                                   // my right edge IS my neighbour's left edge
        // the walked points coincide once the neighbour is moved one square to the left
        const mine = sidePoints(here[1], 1), theirs = sidePoints(right[3], 3).reverse().map(([x, y]): [number, number] => [x + 1, y]);
        mine.forEach((p, i) => { expect(p[0]).toBeCloseTo(theirs[i]![0], 9); expect(p[1]).toBeCloseTo(theirs[i]![1], 9); });
      }
      if (r < PH - 1) {
        const below = parseShape(shapeOf(c, r + 1, PW, PH));
        expect(here[2]).toEqual(below[0]);
        const mine = sidePoints(here[2], 2).reverse(), theirs = sidePoints(below[0], 0).map(([x, y]): [number, number] => [x, y + 1]);
        mine.forEach((p, i) => { expect(p[0]).toBeCloseTo(theirs[i]![0], 9); expect(p[1]).toBeCloseTo(theirs[i]![1], 9); });
      }
    }
  });

  it("has a tab or a blank on every inside edge, about as many of each, and tabs stay within the overhang bound", () => {
    let tabs = 0, blanks = 0, far = 0;
    for (let r = 0; r < 30; r++) for (let c = 0; c < 30; c++) {
      for (const e of parseShape(shapeOf(c, r, 31, 31))) { if (e.s === 1) tabs++; if (e.s === -1) blanks++; }
      for (const seg of outline(shapeOf(c, r, 31, 31))) for (let i = 1; i + 1 < seg.length; i += 2) { const v = [seg[i] as number, seg[i + 1] as number]; for (const x of v) far = Math.max(far, Math.max(-x, x - 1)); }
    }
    expect(tabs + blanks).toBeGreaterThan(0);
    expect(Math.abs(tabs - blanks) / (tabs + blanks)).toBeLessThan(0.1);
    expect(far).toBeLessThanOrEqual(OVERHANG + 1e-9);
    expect(far).toBeGreaterThan(0.25);                                                       // the tabs really do stick out
  });

  it("makes a closed outline, and an SVG path the server can cut a sprite with", () => {
    const o = outline(shapeOf(3, 2, PW, PH));
    expect(o[0]).toEqual(["M", 0, 0]);
    expect(o.at(-1)).toEqual(["Z"]);
    expect(o.filter((s) => s[0] === "C")).toHaveLength(12);                                  // 4 edges × 3 Béziers
    const d = svgPath(shapeOf(3, 2, PW, PH), 100, 10, 10);
    expect(d.startsWith("M10.000 10.000")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
  });

  it("refuses a malformed code", () => {
    expect(() => parseShape("nope")).toThrow();
    expect(() => parseShape("3".padEnd(24, "0"))).toThrow();
  });
});
