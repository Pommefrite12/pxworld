import { route } from "@/lib/http/route";
import { chunkCount } from "@/lib/puzzle/config";
import { assertFrescoMatches, getFresco, renderOverview } from "@/lib/puzzle/fresco";
import { getBoard, getSettings, readChunks } from "@/lib/puzzle/server";

export const maxDuration = 30;

/** The whole world in one small image: grey where the pieces are not at their place, colour where they are. Cached for a few seconds. */
export const GET = route(async () => {
  const s = await getSettings(), board = getBoard(s), fresco = await getFresco();
  assertFrescoMatches(fresco, s);
  const chunks = await readChunks(Array.from({ length: chunkCount(s) }, (_, i) => i));
  const body = await renderOverview(fresco, board, chunks);
  return new Response(new Uint8Array(body), { headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=0, s-maxage=10, stale-while-revalidate=60" } });
});
