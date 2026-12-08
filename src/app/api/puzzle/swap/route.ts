import { requireActiveViewer } from "@/lib/auth/session";
import { HttpError, json } from "@/lib/http/errors";
import { assertSameOrigin, intParam, route } from "@/lib/http/route";
import { LIMITS, enforceRateLimit } from "@/lib/rate-limit";
import { slotCount } from "@/lib/puzzle/config";
import { getSettings, swapPieces } from "@/lib/puzzle/server";

/**
 * Swaps the pieces lying in two slots. The browser says what it saw (`ea`, `eb`: the piece ids it believes are in `a` and `b`); the database decides,
 * atomically (px_puzzle_swap): the move is spent only if the swap is made, and a piece that lands at its place is locked for good.
 *   200 { status: "ok", … }  done          409 { error: "stale" | "locked", … } somebody was first / the piece is at its place (nothing is spent)
 *   403 no_moves              nothing left to play with today          423 puzzle_closed
 */
export const POST = route(async (req) => {
  assertSameOrigin(req);
  const viewer = await requireActiveViewer();
  if (!viewer.user.emailConfirmed) throw new HttpError(403, "email_not_verified");
  await enforceRateLimit(req, LIMITS.puzzleSwap, viewer.user.id);
  if (Number(req.headers.get("content-length") ?? 0) > 1024) throw new HttpError(413, "too_large");
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const s = await getSettings(), m = slotCount(s), num = (v: unknown) => intParam(typeof v === "number" ? String(v) : null, 0, m - 1);
  const a = num(body?.a), b = num(body?.b), ea = num(body?.ea), eb = num(body?.eb);
  if (a === null || b === null || ea === null || eb === null || a === b) throw new HttpError(400, "bad_request");
  const r = await swapPieces(viewer.user.id, a, b, ea, eb);
  switch (r.status) {
    case "ok": return json(r, { cache: "no-store" });
    case "stale": case "locked": return json({ ...r, error: r.status }, { status: 409, cache: "no-store" });
    case "no_moves": return json({ error: "no_moves" }, { status: 403, cache: "no-store" });
    case "closed": return json({ error: "puzzle_closed" }, { status: 423, cache: "no-store" });
    default: throw new HttpError(400, "bad_request");
  }
});
