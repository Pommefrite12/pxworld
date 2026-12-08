import { json } from "@/lib/http/errors";
import { route } from "@/lib/http/route";
import { LIMITS, enforceRateLimit } from "@/lib/rate-limit";
import { chunkJson, getBoard, getSettings, parseChunkIds, readChunks } from "@/lib/puzzle/server";

/**
 * Some chunks of the board: for each, the piece lying in every slot, whether it is at its place, and the shape of every piece.
 * `?ids=3,4,10` (at most 24), and `&have=3:12,4:7` to say which versions the browser already holds: those that did not change come back in `same`.
 * Never the place a piece belongs to: the browser only gets ids and shapes that carry no address (see shape-code.ts).
 */
export const GET = route(async (req) => {
  await enforceRateLimit(req, LIMITS.puzzleRead);
  const url = new URL(req.url), s = await getSettings(), board = getBoard(s);
  const ids = parseChunkIds(url.searchParams.get("ids"), s, 24);
  const have = new Map<number, number>();
  for (const part of (url.searchParams.get("have") ?? "").split(",").filter(Boolean)) { const [a, b] = part.split(":").map(Number); if (Number.isInteger(a) && Number.isInteger(b)) have.set(a!, b!); }
  const chunks = await readChunks(ids);
  const changed = chunks.filter((c) => have.get(c.id) !== c.version);
  return json(
    { status: s.status, chunks: changed.map((c) => chunkJson(s, board, c)), same: chunks.filter((c) => have.get(c.id) === c.version).map((c) => c.id) },
    { cache: "public, max-age=0, s-maxage=2, stale-while-revalidate=5" },
  );
});
