import { makePerm, type Perm } from "./feistel";

/**
 * The shape of one puzzle: a grid of `pw × ph` slots (the places), each holding one piece. A piece is a square of `n × n` pixels of the picture plus
 * its tabs. Slots are numbered row by row: slot = row × pw + column. Settings live in the database (`puzzle_settings`); these are only their types.
 */
export interface PuzzleParams {
  pw: number;
  ph: number;
  /** Side of a piece's square, in pixels of the picture. */
  n: number;
  /** Side of a chunk, in slots (the unit that is stored, sent and versioned). */
  chunk: number;
  /** Secret seed: the two permutations come from it. Never sent to a browser. */
  seed: string;
}

export const slotCount = (p: Pick<PuzzleParams, "pw" | "ph">): number => p.pw * p.ph;
export const slotOf = (p: Pick<PuzzleParams, "pw">, col: number, row: number): number => row * p.pw + col;
export const slotCol = (p: Pick<PuzzleParams, "pw">, slot: number): number => slot % p.pw;
export const slotRow = (p: Pick<PuzzleParams, "pw">, slot: number): number => Math.floor(slot / p.pw);

export const chunksAcross = (p: Pick<PuzzleParams, "pw" | "chunk">): number => Math.ceil(p.pw / p.chunk);
export const chunksDown = (p: Pick<PuzzleParams, "ph" | "chunk">): number => Math.ceil(p.ph / p.chunk);
export const chunkCount = (p: Pick<PuzzleParams, "pw" | "ph" | "chunk">): number => chunksAcross(p) * chunksDown(p);
/** The chunk that holds a slot, and the slot's place inside it (row-major, chunk-wide rows; the last chunks of a row/column may be narrower). */
export function chunkOfSlot(p: Pick<PuzzleParams, "pw" | "chunk">, slot: number): { id: number; index: number } {
  const col = slot % p.pw, row = Math.floor(slot / p.pw), cc = Math.floor(col / p.chunk), cr = Math.floor(row / p.chunk);
  return { id: cr * chunksAcross(p) + cc, index: (row - cr * p.chunk) * p.chunk + (col - cc * p.chunk) };
}
/** The slots of a chunk, in storage order; `null` where the chunk sticks out of the grid. Always `chunk × chunk` entries. */
export function chunkSlots(p: Pick<PuzzleParams, "pw" | "ph" | "chunk">, id: number): (number | null)[] {
  const across = chunksAcross(p), cc = id % across, cr = Math.floor(id / across), out: (number | null)[] = [];
  for (let j = 0; j < p.chunk; j++) for (let i = 0; i < p.chunk; i++) {
    const col = cc * p.chunk + i, row = cr * p.chunk + j;
    out.push(col < p.pw && row < p.ph ? row * p.pw + col : null);
  }
  return out;
}

/** The two permutations of a puzzle and the questions the rest of the code asks of them. */
export interface Board {
  readonly params: PuzzleParams;
  /** Id of the piece that belongs in `slot`. */
  pieceFor(slot: number): number;
  /** The slot a piece belongs to (server only: this is the answer). */
  homeOf(piece: number): number;
  /** Id of the piece that lies in `slot` when the game starts: never the one that belongs there. */
  initialPiece(slot: number): number;
}

export function makeBoard(params: PuzzleParams): Board {
  const m = slotCount(params);
  const P: Perm = makePerm(`P:${params.seed}`, m), S: Perm = makePerm(`S:${params.seed}`, m);
  // ρ = S ∘ (+1) ∘ S⁻¹ : a permutation made of ONE cycle, so it has no fixed point (for m > 1) and looks random.
  const rho = (s: number): number => S.forward((S.inverse(s) + 1) % m);
  return {
    params,
    pieceFor: (slot) => P.forward(slot),
    homeOf: (piece) => P.inverse(piece),
    initialPiece: (slot) => P.forward(m > 1 ? rho(slot) : slot),
  };
}
