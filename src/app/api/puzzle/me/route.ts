import { getViewer } from "@/lib/auth/session";
import { json } from "@/lib/http/errors";
import { route } from "@/lib/http/route";
import { getBalance } from "@/lib/puzzle/server";

/** The signed-in player's moves (the free one of the day, the paid ones) and score. `{ signedIn: false }` for a visitor. */
export const GET = route(async () => {
  const viewer = await getViewer();
  if (!viewer) return json({ signedIn: false }, { cache: "no-store" });
  return json({ signedIn: true, username: viewer.profile.username, emailConfirmed: viewer.user.emailConfirmed, ...(await getBalance(viewer.user.id)) }, { cache: "no-store" });
});
