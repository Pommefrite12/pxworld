import { HttpError } from "@/lib/http/errors";
import { intParam, route } from "@/lib/http/route";
import { LIMITS, enforceRateLimit } from "@/lib/rate-limit";
import { assertFrescoMatches, getFresco, renderAtlas } from "@/lib/puzzle/fresco";
import { PREVIEW_CACHE, getBoard, getSettings, parseChunkIds, previewRequested, readChunks, solvedChunk } from "@/lib/puzzle/server";

export const maxDuration = 30;

/**
 * The sprites of a chunk in one lossless WebP (see renderAtlas): grey for the pieces that are not at their place, colour for those that are.
 * `?v=` is the version the browser holds. An atlas of a given version never changes, so it is cached for good under its own address;
 * if the chunk has moved on since, the answer is 409 and the browser asks for the chunk again.
 * `&preview=1` (administrators only): the sprites of the finished picture, all in colour, never cached publicly.
 */
export const GET = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  await enforceRateLimit(req, LIMITS.puzzleAtlas);
  const s = await getSettings(), { id: raw } = await ctx.params, v = intParam(new URL(req.url).searchParams.get("v"), 0, 1e9);
  const [id] = parseChunkIds(raw, s, 1);
  if (id === undefined || v === null) throw new HttpError(400, "bad_request");
  const preview = await previewRequested(req), board = getBoard(s);
  const chunk = preview ? solvedChunk(s, board, id) : (await readChunks([id]))[0];
  if (!chunk) throw new HttpError(404, "not_found");
  if (chunk.version !== v) return new Response(JSON.stringify({ error: "stale", version: chunk.version }), { status: 409, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  const fresco = await getFresco();
  assertFrescoMatches(fresco, s);
  const body = await renderAtlas(fresco, board, chunk);
  return new Response(new Uint8Array(body), { headers: { "Content-Type": "image/webp", "Cache-Control": preview ? PREVIEW_CACHE : "public, max-age=31536000, immutable" } });
});
