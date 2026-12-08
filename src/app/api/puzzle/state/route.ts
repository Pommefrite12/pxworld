import { json } from "@/lib/http/errors";
import { route } from "@/lib/http/route";
import { chunkCount } from "@/lib/puzzle/config";
import { spriteMargin, spriteSize } from "@/lib/puzzle/fresco";
import { getSettings, getTotals } from "@/lib/puzzle/server";

/** The public card of the puzzle: its size, its state and the world's counters (real ones: summed from the database). Never the seed. */
export const GET = route(async () => {
  const s = await getSettings(), totals = await getTotals(s);
  return json(
    { status: s.status, pw: s.pw, ph: s.ph, n: s.n, chunk: s.chunk, chunks: chunkCount(s), margin: spriteMargin(s.n), sprite: spriteSize(s.n), ...totals },
    { cache: "public, s-maxage=5, stale-while-revalidate=30" },
  );
});
