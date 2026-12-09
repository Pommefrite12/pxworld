import "server-only";
import { requireStaff } from "@/lib/auth/session";
import { query, queryOne } from "@/lib/db/pool";
import { HttpError } from "@/lib/http/errors";
import { chunkCount, chunkSlots, makeBoard, slotCount, type Board, type PuzzleParams } from "./config";
import { OFF_GRID, type ChunkData } from "./fresco";
import { shapeOf } from "./shape-code";

/** The data layer of the puzzle: the settings, the board (the two permutations), the chunks and what the routes make of them. */
export type PuzzleStatus = "draft" | "open" | "paused" | "complete";
export interface PuzzleSettings extends PuzzleParams { status: PuzzleStatus }

const g = globalThis as unknown as { __pxPuzzle?: { at: number; s: PuzzleSettings }; __pxBoard?: { key: string; board: Board } };

/** The settings, read at most every 10 seconds (the seed and the size never change once the game has begun; the status may). */
export async function getSettings(): Promise<PuzzleSettings> {
  const hit = g.__pxPuzzle;
  if (hit && Date.now() - hit.at < 10_000) return hit.s;
  const row = await queryOne<PuzzleParams & { status: PuzzleStatus }>("select seed, pw, ph, n, chunk, status from public.puzzle_settings where id = 1");
  if (!row) throw new HttpError(503, "puzzle_not_ready");
  const s: PuzzleSettings = { seed: row.seed, pw: row.pw, ph: row.ph, n: row.n, chunk: row.chunk, status: row.status };
  g.__pxPuzzle = { at: Date.now(), s };
  return s;
}
export function forgetSettings(): void { g.__pxPuzzle = undefined; }

export function getBoard(s: PuzzleParams): Board {
  const key = `${s.seed}:${s.pw}x${s.ph}:${s.chunk}`;
  if (g.__pxBoard?.key === key) return g.__pxBoard.board;
  const board = makeBoard(s);
  g.__pxBoard = { key, board };
  return board;
}

/** Chunk ids from a query string ("3,4,10"), checked against the grid. */
export function parseChunkIds(raw: string | null, s: PuzzleParams, max: number): number[] {
  if (!raw) return [];
  const total = chunkCount(s), ids = new Set<number>();
  for (const part of raw.split(",")) {
    if (!/^\d{1,9}$/.test(part)) throw new HttpError(400, "bad_request");
    const id = Number(part);
    if (id >= total) throw new HttpError(404, "not_found");
    ids.add(id);
    if (ids.size > max) throw new HttpError(400, "too_many");
  }
  return [...ids].sort((a, b) => a - b);
}

/** Reads (and creates, the first time) the given chunks. */
export async function readChunks(ids: number[]): Promise<ChunkData[]> {
  if (ids.length === 0) return [];
  const rows = await query<{ id: number; version: number; pieces: Buffer; locked: Buffer }>("select id, version, pieces, locked from public.px_puzzle_chunks($1)", [ids]);
  return rows.map((r) => {
    const pieces = new Uint32Array(r.pieces.length / 4);
    for (let i = 0; i < pieces.length; i++) pieces[i] = r.pieces.readUInt32BE(i * 4);
    return { id: r.id, version: r.version, pieces, locked: new Uint8Array(r.locked) };
  });
}

/**
 * The owner's preview of the FINISHED picture: every piece of the chunk at its place, computed from the permutation, never read from or written to the
 * database (the game itself is not touched). It is the answer of the puzzle, so it is only ever served to an administrator, and never cached publicly.
 */
export function solvedChunk(s: PuzzleSettings, board: Board, id: number): ChunkData {
  const slots = chunkSlots(s, id), pieces = new Uint32Array(slots.length), locked = new Uint8Array(slots.length).fill(1);
  slots.forEach((slot, i) => { pieces[i] = slot === null ? OFF_GRID : board.pieceFor(slot); });
  return { id, version: 0, pieces, locked };
}
/** Is this request for the preview (`?preview=1`)? Then the viewer must be an administrator (403 otherwise). */
export async function previewRequested(req: Request): Promise<boolean> {
  if (new URL(req.url).searchParams.get("preview") !== "1") return false;
  await requireStaff("admin");
  return true;
}
export const PREVIEW_CACHE = "private, no-store";

/** What the browser gets for a chunk: the pieces and their shapes, in storage order (-1 and "" where the chunk sticks out of the grid). */
export interface ChunkJson { id: number; v: number; p: number[]; l: string; s: string[] }
export function chunkJson(s: PuzzleSettings, board: Board, c: ChunkData): ChunkJson {
  const slots = chunkSlots(s, c.id), key = `shape:${s.seed}`;
  const p: number[] = [], sh: string[] = [];
  let l = "";
  slots.forEach((slot, i) => {
    const piece = c.pieces[i]!;
    if (slot === null || piece === OFF_GRID) { p.push(-1); sh.push(""); l += "1"; return; }
    const home = board.homeOf(piece);
    p.push(piece);
    sh.push(shapeOf(key, home % s.pw, Math.floor(home / s.pw), s.pw, s.ph));
    l += c.locked[i] === 1 ? "1" : "0";
  });
  return { id: c.id, v: c.version, p, l, s: sh };
}

export interface WorldTotals { pieces: number; locked: number; swaps: number; players: number }
export async function getTotals(s: PuzzleParams): Promise<WorldTotals> {
  const [row] = await query<{ swaps: number; locked: number; players: number }>(
    `select coalesce((select sum(swaps) from public.puzzle_counters), 0) as swaps, coalesce((select sum(locked) from public.puzzle_counters), 0) as locked,
            (select count(*) from public.puzzle_players where swaps > 0) as players`);
  return { pieces: slotCount(s), locked: Number(row?.locked ?? 0), swaps: Number(row?.swaps ?? 0), players: Number(row?.players ?? 0) };
}

export interface Balance { free_available: boolean; paid_moves: number; swaps: number; placed: number }
export async function getBalance(userId: string): Promise<Balance> {
  const row = await queryOne<{ b: Balance }>("select public.px_puzzle_balance($1) as b", [userId]);
  return row!.b;
}

export interface SwapResult {
  status: "ok" | "stale" | "locked" | "no_moves" | "closed" | "invalid";
  piece_a?: number; piece_b?: number; locked_a?: boolean; locked_b?: boolean;
  chunk_a?: number; chunk_b?: number; version_a?: number; version_b?: number; free_available?: boolean; paid_moves?: number;
}
export async function swapPieces(userId: string, a: number, b: number, expectA: number, expectB: number): Promise<SwapResult> {
  const row = await queryOne<{ r: SwapResult }>("select public.px_puzzle_swap($1, $2, $3, $4, $5) as r", [userId, a, b, expectA, expectB]);
  return row!.r;
}
