import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { chunkCount, chunkOfSlot, makeBoard, slotCount, type PuzzleParams } from "@/lib/puzzle/config";
import { closeDb, createUser, pool } from "./helpers";

afterAll(closeDb);

const params: PuzzleParams = { pw: 8, ph: 6, n: 16, chunk: 4, seed: "swap-seed" }; // 48 slots in 4 chunks, the last ones half empty
const board = makeBoard(params);
const M = slotCount(params);

type Result = { status: string; piece_a?: number; piece_b?: number; locked_a?: boolean; locked_b?: boolean; chunk_a?: number; chunk_b?: number; version_a?: number; version_b?: number; free_available?: boolean; paid_moves?: number };
const swap = async (user: string, a: number, b: number, ea: number, eb: number): Promise<Result> =>
  (await pool.query(`select public.px_puzzle_swap($1, $2, $3, $4, $5) as r`, [user, a, b, ea, eb])).rows[0].r;
const trySwap = (user: string, a: number, b: number) => swap(user, a, b, board.initialPiece(a), board.initialPiece(b));
const player = async (user: string) => (await pool.query(`select * from public.puzzle_players where user_id = $1`, [user])).rows[0];
const count = async (t: string) => Number((await pool.query(`select count(*) as n from public.${t}`)).rows[0].n);

/** The whole state as an array: the piece lying in each slot, and whether it is locked. */
async function state() {
  const { rows } = await pool.query(`select * from public.px_puzzle_chunks($1)`, [Array.from({ length: chunkCount(params) }, (_, i) => i)]);
  const pieces: number[] = Array(M).fill(-1), locked: boolean[] = Array(M).fill(false), versions: number[] = [];
  for (const r of rows) {
    versions[r.id] = r.version;
    for (let slot = 0; slot < M; slot++) { const { id, index } = chunkOfSlot(params, slot); if (id === r.id) { pieces[slot] = (r.pieces as Buffer).readUInt32BE(index * 4); locked[slot] = (r.locked as Buffer)[index] === 1; } }
  }
  return { pieces, locked, versions };
}
async function giveMoves(user: string, n: number) { await pool.query(`insert into public.puzzle_players (user_id, paid_moves) values ($1, $2) on conflict (user_id) do update set paid_moves = $2`, [user, n]); }

beforeEach(async () => {
  await pool.query("truncate public.puzzle_chunks, public.puzzle_players, public.puzzle_moves");
  await pool.query("update public.puzzle_counters set swaps = 0, locked = 0");
  await pool.query(`update public.puzzle_settings set pw = $1, ph = $2, chunk = $3, seed = $4, status = 'open' where id = 1`, [params.pw, params.ph, params.chunk, params.seed]);
});

describe("swapping two pieces", () => {
  it("moves both pieces, bumps the version of the chunk, spends the free move and logs the swap", async () => {
    const u = await createUser("swapper");
    const r = await trySwap(u, 0, 21);
    expect(r.status).toBe("ok");
    expect([r.piece_a, r.piece_b]).toEqual([board.initialPiece(21), board.initialPiece(0)]);
    const s = await state();
    expect(s.pieces[0]).toBe(board.initialPiece(21));
    expect(s.pieces[21]).toBe(board.initialPiece(0));
    expect(s.versions[chunkOfSlot(params, 0).id]).toBe(1);
    const p = await player(u);
    expect(p.swaps).toBe(1);
    expect(p.free_day).not.toBeNull();
    expect(r.free_available).toBe(false);
    const moves = (await pool.query(`select * from public.puzzle_moves where user_id = $1`, [u])).rows;
    expect(moves).toHaveLength(1);
    expect([moves[0].slot_a, moves[0].slot_b, Number(moves[0].piece_a), Number(moves[0].piece_b), moves[0].paid]).toEqual([0, 21, board.initialPiece(0), board.initialPiece(21), false]);
    expect((await pool.query(`select sum(swaps) as n from public.puzzle_counters`)).rows[0].n).toBe("1");
  });

  it("works inside one chunk (both slots in the same chunk: one write, one version)", async () => {
    const u = await createUser("samechunk");
    expect(chunkOfSlot(params, 0).id).toBe(chunkOfSlot(params, 9).id);
    const r = await trySwap(u, 0, 9);
    expect(r.status).toBe("ok");
    const s = await state();
    expect([s.pieces[0], s.pieces[9]]).toEqual([board.initialPiece(9), board.initialPiece(0)]);
    expect(s.versions[chunkOfSlot(params, 0).id]).toBe(1);
  });

  it("locks a piece that lands at its place, once and for all, and scores it", async () => {
    const u = await createUser("lucky");
    await giveMoves(u, 5);
    const a = 5;
    const b = Array.from({ length: M }, (_, s) => s).find((s) => board.initialPiece(s) === board.pieceFor(a))!; // the piece that belongs at a lies at b
    const r = await trySwap(u, a, b);
    expect(r.status).toBe("ok");
    expect(r.locked_a).toBe(true);
    const s = await state();
    expect(s.pieces[a]).toBe(board.pieceFor(a));
    expect(s.locked[a]).toBe(true);
    expect((await player(u)).placed).toBeGreaterThanOrEqual(1);
    expect((await pool.query(`select sum(locked) as n from public.puzzle_counters`)).rows[0].n).toBe(String((await player(u)).placed));
    // it can no longer move, and a refused move costs nothing
    const before = await player(u);
    const again = await swap(u, a, 30, board.pieceFor(a), board.initialPiece(30));
    expect(again.status).toBe("locked");
    expect((await player(u)).paid_moves).toBe(before.paid_moves);
    expect((await state()).pieces[a]).toBe(board.pieceFor(a));
  });

  it("is refused, for nothing, when what the player saw is out of date", async () => {
    const [u, v] = [await createUser("first"), await createUser("second")];
    expect((await trySwap(u, 2, 40)).status).toBe("ok");
    const before = await state();
    const late = await trySwap(v, 2, 17); // v still thinks slot 2 holds its starting piece
    expect(late.status).toBe("stale");
    expect(late.piece_a).toBe(board.initialPiece(40)); // what is really there now
    expect((await state()).pieces).toEqual(before.pieces);
    expect(await player(v)).toMatchObject({ swaps: 0, free_day: null, paid_moves: 0 }); // nothing was spent
    expect(await count("puzzle_moves")).toBe(1);
  });

  it("refuses bad requests", async () => {
    const u = await createUser("clumsy");
    expect((await swap(u, 3, 3, 1, 1)).status).toBe("invalid");
    expect((await swap(u, -1, 3, 1, 1)).status).toBe("invalid");
    expect((await swap(u, 0, M, 1, 1)).status).toBe("invalid");
    expect((await pool.query(`select public.px_puzzle_swap($1, 0, 1, null, 5) as r`, [u])).rows[0].r.status).toBe("invalid");
    expect(await count("puzzle_moves")).toBe(0);
  });

  it("does nothing when the puzzle is not open", async () => {
    const u = await createUser("early");
    for (const st of ["draft", "paused", "complete"]) {
      await pool.query(`update public.puzzle_settings set status = $1 where id = 1`, [st]);
      expect((await trySwap(u, 0, 1)).status).toBe("closed");
    }
    expect(await count("puzzle_moves")).toBe(0);
  });
});

describe("the moves of a player", () => {
  it("are one free move a day (not saved up), then paid ones", async () => {
    const u = await createUser("daily");
    expect((await trySwap(u, 0, 10)).status).toBe("ok");
    expect((await trySwap(u, 1, 11)).status).toBe("no_moves");        // the free move of today is used
    expect((await pool.query(`select public.px_puzzle_balance($1) as b`, [u])).rows[0].b).toMatchObject({ free_available: false, paid_moves: 0 });
    await pool.query(`update public.puzzle_players set free_day = free_day - 1 where user_id = $1`, [u]); // it is the next day
    expect((await pool.query(`select public.px_puzzle_balance($1) as b`, [u])).rows[0].b).toMatchObject({ free_available: true });
    expect((await trySwap(u, 1, 11)).status).toBe("ok");
    expect((await trySwap(u, 2, 12)).status).toBe("no_moves");
    await pool.query(`update public.puzzle_players set free_day = free_day - 30 where user_id = $1`, [u]); // a month without playing: still ONE free move, not thirty
    expect((await trySwap(u, 2, 12)).status).toBe("ok");
    expect((await trySwap(u, 3, 13)).status).toBe("no_moves");
  });

  it("use the free move first, then the paid ones, never going below zero", async () => {
    const u = await createUser("paying");
    await giveMoves(u, 2);
    const r1 = await trySwap(u, 0, 10), r2 = await trySwap(u, 1, 11), r3 = await trySwap(u, 2, 12), r4 = await trySwap(u, 3, 13);
    expect([r1.status, r2.status, r3.status, r4.status]).toEqual(["ok", "ok", "ok", "no_moves"]);
    expect([r1.paid_moves, r2.paid_moves, r3.paid_moves]).toEqual([2, 1, 0]);
    expect((await pool.query(`select paid from public.puzzle_moves where user_id = $1 order by id`, [u])).rows.map((r) => r.paid)).toEqual([false, true, true]);
  });

  it("show a newcomer one free move", async () => {
    const u = await createUser("newcomer");
    expect((await pool.query(`select public.px_puzzle_balance($1) as b`, [u])).rows[0].b).toEqual({ free_available: true, paid_moves: 0, swaps: 0, placed: 0 });
  });
});

describe("many players at once", () => {
  it("never lose or duplicate a piece, and every accepted swap is counted exactly once", async () => {
    const users = await Promise.all(Array.from({ length: 12 }, (_, i) => createUser(`crowd${i}`)));
    await Promise.all(users.map((u) => giveMoves(u, 1000)));
    const ok: number[] = [], other: string[] = [];
    let rng = 12345;
    const rand = (n: number) => { rng = (Math.imul(rng, 1103515245) + 12345) >>> 0; return rng % n; };
    const one = async (u: string) => {
      const a = rand(M); let b = rand(M); if (b === a) b = (a + 1) % M;
      const { pieces } = await state();                    // what this player sees; another player may move first
      const r = await swap(u, a, b, pieces[a]!, pieces[b]!);
      if (r.status === "ok") ok.push(1); else other.push(r.status);
    };
    for (let round = 0; round < 10; round++) await Promise.all(users.map(one)); // ten waves of twelve players moving at the same moment
    const s = await state();
    const all = [...s.pieces].sort((x, y) => x - y);
    expect(all).toEqual(Array.from({ length: M }, (_, i) => i).map((_, i) => all[i]!)); // length M, filled
    expect(new Set(s.pieces).size).toBe(M);                                                // each piece exactly once
    expect(Math.min(...s.pieces)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...s.pieces)).toBeLessThan(M);
    expect(await count("puzzle_moves")).toBe(ok.length);
    expect(Number((await pool.query(`select sum(swaps) as n from public.puzzle_counters`)).rows[0].n)).toBe(ok.length);
    // every locked slot holds the piece that belongs there, and every piece at its place is locked
    s.pieces.forEach((p, slot) => expect(s.locked[slot], `slot ${slot}`).toBe(p === board.pieceFor(slot)));
    expect(ok.length).toBeGreaterThan(40);                                                 // most go through
    expect(ok.length + other.length).toBe(120);
    expect(new Set(other)).toSatisfy((set: Set<string>) => [...set].every((x) => x === "stale" || x === "locked")); // and the others are refused cleanly
  });

  it("serialise one player's simultaneous moves: the same free move cannot be spent twice", async () => {
    const u = await createUser("double");
    const results = await Promise.all([0, 1, 2, 3, 4, 5].map((k) => trySwap(u, k, k + 20)));
    expect(results.filter((r) => r.status === "ok")).toHaveLength(1);
    expect(results.filter((r) => r.status === "no_moves")).toHaveLength(5);
    expect(await count("puzzle_moves")).toBe(1);
  });
});

describe("finishing", () => {
  it("closes the puzzle when the last piece is home", async () => {
    // a 2 × 2 puzzle: four slots, so two swaps at most to finish
    await pool.query("truncate public.puzzle_chunks, public.puzzle_players, public.puzzle_moves");
    await pool.query(`update public.puzzle_settings set pw = 2, ph = 2, chunk = 2, seed = 'tiny' where id = 1`);
    const tiny = makeBoard({ pw: 2, ph: 2, n: 16, chunk: 2, seed: "tiny" });
    const u = await createUser("finisher");
    await giveMoves(u, 20);
    const read = async () => (await pool.query(`select * from public.px_puzzle_chunks($1)`, [[0]])).rows[0];
    for (let guard = 0; guard < 12; guard++) {
      const row = await read();
      const pieces = [0, 1, 2, 3].map((i) => (row.pieces as Buffer).readUInt32BE(i * 4)), locked = [0, 1, 2, 3].map((i) => (row.locked as Buffer)[i] === 1);
      const free = [0, 1, 2, 3].filter((s) => !locked[s]);
      if (free.length === 0) break;
      // put the piece that belongs at the first free slot there
      const a = free[0]!, b = free.find((s) => pieces[s] === tiny.pieceFor(a))!;
      expect((await swap(u, a, b, pieces[a]!, pieces[b]!)).status).toBe("ok");
    }
    expect((await pool.query(`select status from public.puzzle_settings`)).rows[0].status).toBe("complete");
    expect(Number((await pool.query(`select sum(locked) as n from public.puzzle_counters`)).rows[0].n)).toBe(4);
  });
});
