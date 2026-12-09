import { route } from "@/lib/http/route";
import { chunkCount } from "@/lib/puzzle/config";
import { assertFrescoMatches, getFresco, renderOverview } from "@/lib/puzzle/fresco";
import { PREVIEW_CACHE, getBoard, getSettings, previewRequested, readChunks, solvedChunk } from "@/lib/puzzle/server";

export const maxDuration = 30;

/**
 * The whole world in one small image: grey where the pieces are not at their place, colour where they are. Cached for a few seconds.
 * `?preview=1` (administrators only): the finished picture, all in colour, never cached publicly.
 */
export const GET = route(async (req) => {
  const s = await getSettings(), board = getBoard(s), fresco = await getFresco();
  assertFrescoMatches(fresco, s);
  const ids = Array.from({ length: chunkCount(s) }, (_, i) => i), preview = await previewRequested(req);
  const chunks = preview ? ids.map((id) => solvedChunk(s, board, id)) : await readChunks(ids);
  const body = await renderOverview(fresco, board, chunks);
  return new Response(new Uint8Array(body), { headers: { "Content-Type": "image/webp", "Cache-Control": preview ? PREVIEW_CACHE : "public, max-age=0, s-maxage=10, stale-while-revalidate=60" } });
});
