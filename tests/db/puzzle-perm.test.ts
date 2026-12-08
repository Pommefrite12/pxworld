import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { makePerm } from "@/lib/puzzle/feistel";
import { chunkCount, chunkSlots, makeBoard } from "@/lib/puzzle/config";
import { closeDb, pool } from "./helpers";

afterAll(closeDb);

const sql = async (text: string, params: unknown[] = []) => (await pool.query(text, params)).rows;

describe("the permutation in the database is the one in TypeScript", () => {
  it.each([2, 3, 100, 7600, 100_000_000, 2 ** 32])("gives the same numbers, forward and back, for %i pieces", async (size) => {
    const p = makePerm("a secret", size);
    const xs = [0, 1, 2, size - 1, Math.floor(size / 2), Math.floor(size / 3), Math.floor(size * 0.77)].filter((x) => x >= 0 && x < size);
    for (const x of xs) {
      const [{ f }] = await sql(`select public.px_puzzle_perm($1, $2, $3, false) as f`, ["a secret", size, x]);
      const [{ b }] = await sql(`select public.px_puzzle_perm($1, $2, $3, true) as b`, ["a secret", size, x]);
      expect(Number(f), `forward ${x}`).toBe(p.forward(x));
      expect(Number(b), `inverse ${x}`).toBe(p.inverse(x));
    }
  });

  it("is a bijection in the database as well", async () => {
    const rows = await sql(`select count(distinct public.px_puzzle_perm('k', 500, x)) as n from generate_series(0, 499) x`);
    expect(Number(rows[0].n)).toBe(500);
  });

  it("refuses what is out of range", async () => {
    await expect(sql(`select public.px_puzzle_perm('k', 10, 10)`)).rejects.toThrow(/out of range/);
    await expect(sql(`select public.px_puzzle_perm('k', 0, 0)`)).rejects.toThrow(/size/);
  });

  it("starts every slot with the piece the TypeScript board expects", async () => {
    for (const size of [6, 7600]) {
      const board = makeBoard({ pw: size === 6 ? 3 : 100, ph: size === 6 ? 2 : 76, n: 16, chunk: 16, seed: "seedy" });
      for (const slot of [0, 1, 2, 5, Math.floor(size / 2), size - 1]) {
        const [{ p }] = await sql(`select public.px_puzzle_initial_piece($1, $2, $3) as p`, ["seedy", size, slot]);
        expect(Number(p), `slot ${slot} of ${size}`).toBe(board.initialPiece(slot));
      }
    }
  });
});

describe("chunks created on demand", () => {
  beforeEach(async () => {
    await pool.query("truncate public.puzzle_chunks, public.puzzle_players, public.puzzle_moves");
    await pool.query(`update public.puzzle_settings set pw = 37, ph = 21, chunk = 16, seed = 'chunky', status = 'open' where id = 1`);
  });

  it("hold the starting piece of each slot, in storage order, and the slots outside the grid are closed", async () => {
    const params = { pw: 37, ph: 21, n: 16, chunk: 16, seed: "chunky" };
    const board = makeBoard(params), count = chunkCount(params);
    expect(count).toBe(3 * 2);
    const rows = await sql(`select * from public.px_puzzle_chunks($1)`, [Array.from({ length: count }, (_, i) => i)]);
    expect(rows).toHaveLength(count);
    for (const row of rows) {
      const slots = chunkSlots(params, row.id as number), pieces = row.pieces as Buffer, locked = row.locked as Buffer;
      expect(pieces.length).toBe(256 * 4);
      expect(locked.length).toBe(256);
      expect(row.version).toBe(0);
      slots.forEach((slot, i) => {
        if (slot === null) { expect(pieces.readUInt32BE(i * 4)).toBe(0xffffffff); expect(locked[i]).toBe(1); }
        else { expect(pieces.readUInt32BE(i * 4)).toBe(board.initialPiece(slot)); expect(locked[i]).toBe(0); }
      });
    }
  });

  it("are created once, and by whoever comes first", async () => {
    await Promise.all(Array.from({ length: 8 }, () => sql(`select * from public.px_puzzle_chunks($1)`, [[0, 1]])));
    expect(Number((await sql(`select count(*) as n from public.puzzle_chunks`))[0].n)).toBe(2);
  });

  it("refuse a chunk that does not exist", async () => {
    await expect(sql(`select * from public.px_puzzle_chunks($1)`, [[99]])).rejects.toThrow(/no such chunk/);
  });

  it("freeze the seed and the size once the game has begun", async () => {
    await sql(`select * from public.px_puzzle_chunks($1)`, [[0]]);
    await expect(sql(`update public.puzzle_settings set seed = 'other' where id = 1`)).rejects.toThrow(/has begun/);
    await expect(sql(`update public.puzzle_settings set pw = 40 where id = 1`)).rejects.toThrow(/has begun/);
    await sql(`update public.puzzle_settings set status = 'paused' where id = 1`); // the rest can change
  });
});
