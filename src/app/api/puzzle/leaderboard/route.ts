import { query } from "@/lib/db/pool";
import { json } from "@/lib/http/errors";
import { route } from "@/lib/http/route";

/** The best players (pieces put at their place) and the countries that did most. Real rows only; accounts that are suspended or deleted do not show. */
export const GET = route(async () => {
  const players = await query<{ username: string; country: string | null; placed: number; swaps: number }>(
    `select p.username, p.country, pl.placed, pl.swaps
       from public.puzzle_players pl join public.profiles p on p.id = pl.user_id
      where pl.placed > 0 and p.status = 'active' and p.deleted_at is null
      order by pl.placed desc, pl.swaps asc, pl.created_at asc limit 25`);
  const countries = await query<{ country: string; placed: number; players: number }>(
    `select p.country, sum(pl.placed)::int as placed, count(*)::int as players
       from public.puzzle_players pl join public.profiles p on p.id = pl.user_id
      where pl.placed > 0 and p.country is not null and p.status = 'active' and p.deleted_at is null
      group by p.country order by 2 desc, 3 desc limit 25`);
  return json({ players, countries }, { cache: "public, s-maxage=30, stale-while-revalidate=120" });
});
