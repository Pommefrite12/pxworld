-- The planetary puzzle (migration 31): the database side.
--
-- A very large picture is cut into `pw × ph` pieces and shuffled; everybody on the site swaps pieces two by two until each is back where it belongs
-- (docs/PUZZLE/CONCEPTION.md explains the whole design). This migration adds the tables and functions; the application (src/lib/puzzle, src/app/api/puzzle)
-- reads and writes ONLY through them. Hieropix itself is not touched.
--
-- How the answer stays secret and the state stays small:
--   * the places and the pieces are numbered; `px_puzzle_perm` is a keyed permutation (a Feistel network with MD5 as its round function, 6 rounds, cycle
--     walking), computed on demand, never stored: the id of the piece that BELONGS at slot s is P(s), the shuffle comes from a second permutation S.
--     The browser only ever sees piece ids, which look random: it cannot work out where a piece belongs. The same arithmetic runs in TypeScript
--     (src/lib/puzzle/feistel.ts); tests/db/puzzle-perm.test.ts checks both give the same numbers.
--   * the state is stored per CHUNK of 16 × 16 slots, created lazily the first time somebody looks at it: `pieces` = the piece id in each slot (4 bytes,
--     big-endian), `locked` = one byte per slot (1 = the piece is at its place and can no longer move), `version` = counted up at each change.
--     A world of 100 million pieces is ~390 000 chunks of ~1.3 KB, and only the chunks somebody has looked at exist.
--   * a swap is ONE function (`px_puzzle_swap`) that locks the player, then the (at most two) chunks in ascending order, checks what the player saw
--     (a stale view is refused, and costs nothing), swaps, locks the pieces that landed home, spends the move and logs it: all or nothing.
--
-- Nothing here is reachable through the browser's keys: row-level security is on and the tables are revoked from `anon` and `authenticated`;
-- every function is for the server only.
--
-- To undo: drop the nine objects below (`px_puzzle_*` functions, the five `puzzle_*` tables, `puzzle_counters`).

/* ------------------------------------------------------------------ settings (one row) */

create table public.puzzle_settings (
  id                 smallint primary key default 1 check (id = 1),
  -- the secret that the two permutations come from: never sent to a browser, never changed once a chunk exists
  seed               text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  pw                 integer not null default 99  check (pw between 2 and 100000),
  ph                 integer not null default 92  check (ph between 2 and 100000),
  -- side of a piece's square, in pixels of the picture
  n                  integer not null default 16 check (n between 4 and 64),
  -- side of a chunk, in slots
  chunk              integer not null default 16 check (chunk between 2 and 64),
  status             text not null default 'open' check (status in ('draft', 'open', 'paused', 'complete')),
  free_moves_per_day integer not null default 1 check (free_moves_per_day = 1),
  started_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
insert into public.puzzle_settings (id) values (1);

-- The numbering of the places and the seed must not change under a game that has begun.
create function public.px_puzzle_settings_guard() returns trigger language plpgsql as $$
begin
  if (new.seed, new.pw, new.ph, new.chunk) is distinct from (old.seed, old.pw, old.ph, old.chunk)
     and exists (select 1 from public.puzzle_chunks) then
    raise exception 'the puzzle has begun: its seed and its size can no longer change (empty puzzle_chunks first, in a test or a reset)';
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.px_puzzle_settings_guard() from public, anon, authenticated;

/* ------------------------------------------------------------------ state: chunks, players, counters, moves */

create table public.puzzle_chunks (
  id         integer primary key,
  pieces     bytea not null,
  locked     bytea not null,
  version    integer not null default 0,
  updated_at timestamptz not null default now()
);
create trigger puzzle_settings_guard before update on public.puzzle_settings for each row execute function public.px_puzzle_settings_guard();

-- One row per player, created at the first move. The daily free move does not accumulate: it is there again after 00:00 UTC, used or not.
create table public.puzzle_players (
  user_id      uuid primary key references public.profiles (id) on delete cascade,
  free_day     date,                                            -- the UTC day on which the free move was last used
  paid_moves   integer not null default 0 check (paid_moves >= 0),
  swaps        integer not null default 0,
  placed       integer not null default 0,                      -- pieces this player put at their place (the score)
  last_move_at timestamptz,
  created_at   timestamptz not null default now()
);
create index puzzle_players_placed_idx on public.puzzle_players (placed desc, swaps, created_at);

-- World counters, spread over 16 rows so that thousands of swaps a second do not queue on one row; they are summed when read.
create table public.puzzle_counters (
  shard  smallint primary key,
  swaps  bigint not null default 0,
  locked bigint not null default 0
);
insert into public.puzzle_counters (shard) select g from generate_series(0, 15) g;

-- The log of every swap (the audit trail for anti-fraud and for the player's own history).
create table public.puzzle_moves (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  slot_a     integer not null,
  slot_b     integer not null,
  piece_a    bigint not null,                                   -- the piece that was in slot_a before the swap
  piece_b    bigint not null,
  locked_a   boolean not null,                                  -- is the piece that arrived in slot_a at its place?
  locked_b   boolean not null,
  paid       boolean not null,                                  -- false = the daily free move
  created_at timestamptz not null default now()
);
create index puzzle_moves_user_idx on public.puzzle_moves (user_id, id desc);

alter table public.puzzle_settings enable row level security;
alter table public.puzzle_chunks enable row level security;
alter table public.puzzle_players enable row level security;
alter table public.puzzle_counters enable row level security;
alter table public.puzzle_moves enable row level security;
revoke all on table public.puzzle_settings, public.puzzle_chunks, public.puzzle_players, public.puzzle_counters, public.puzzle_moves from anon, authenticated;

/* ------------------------------------------------------------------ the keyed permutation (twin of src/lib/puzzle/feistel.ts) */

create function public.px_puzzle_round(p_key text, p_round integer, p_v bigint, p_mod bigint) returns bigint
language sql immutable parallel safe as $$
  select (('x' || substr(md5(p_key || ':' || p_round::text || ':' || p_v::text), 1, 8))::bit(32)::bigint) % p_mod
$$;
revoke all on function public.px_puzzle_round(text, integer, bigint, bigint) from public, anon, authenticated;

-- p_x in 0 … p_size−1 → its image (or, with p_inverse, its preimage), both in 0 … p_size−1.
create function public.px_puzzle_perm(p_key text, p_size bigint, p_x bigint, p_inverse boolean default false) returns bigint
language plpgsql immutable parallel safe as $$
declare
  v_bits integer := 2;
  v_mod bigint;
  v bigint := p_x;
  l bigint; r bigint; t bigint; i integer;
begin
  if p_size < 1 or p_size > 4294967296 then raise exception 'size must be between 1 and 2^32'; end if;
  if p_x < 0 or p_x >= p_size then raise exception 'out of range'; end if;
  while (1::bigint << v_bits) < p_size loop v_bits := v_bits + 2; end loop;
  v_mod := 1::bigint << (v_bits / 2);
  loop
    l := v / v_mod; r := v % v_mod;
    if not p_inverse then
      for i in 0..5 loop t := l # public.px_puzzle_round(p_key, i, r, v_mod); l := r; r := t % v_mod; end loop;
    else
      for i in reverse 5..0 loop t := r # public.px_puzzle_round(p_key, i, l, v_mod); r := l; l := t % v_mod; end loop;
    end if;
    v := l * v_mod + r;
    exit when v < p_size;
  end loop;
  return v;
end $$;
revoke all on function public.px_puzzle_perm(text, bigint, bigint, boolean) from public, anon, authenticated;

-- The piece lying in `p_slot` when the game starts (never the one that belongs there): P(ρ(slot)), ρ = S ∘ (+1) ∘ S⁻¹ being one big cycle.
create function public.px_puzzle_initial_piece(p_seed text, p_m bigint, p_slot bigint) returns bigint
language sql immutable parallel safe as $$
  select public.px_puzzle_perm('P:' || p_seed, p_m,
    case when p_m > 1 then public.px_puzzle_perm('S:' || p_seed, p_m, (public.px_puzzle_perm('S:' || p_seed, p_m, p_slot, true) + 1) % p_m, false) else p_slot end,
    false)
$$;
revoke all on function public.px_puzzle_initial_piece(text, bigint, bigint) from public, anon, authenticated;

/* ------------------------------------------------------------------ reading and writing the bytes of a chunk */

create function public.px_puzzle_piece_at(p_pieces bytea, p_index integer) returns bigint
language sql immutable parallel safe as $$
  select (get_byte(p_pieces, p_index * 4)::bigint << 24) | (get_byte(p_pieces, p_index * 4 + 1)::bigint << 16)
       | (get_byte(p_pieces, p_index * 4 + 2)::bigint << 8) | get_byte(p_pieces, p_index * 4 + 3)::bigint
$$;
revoke all on function public.px_puzzle_piece_at(bytea, integer) from public, anon, authenticated;

create function public.px_puzzle_set_piece(p_pieces bytea, p_index integer, p_piece bigint) returns bytea
language plpgsql immutable parallel safe as $$
declare b bytea := p_pieces;
begin
  b := set_byte(b, p_index * 4,     ((p_piece >> 24) & 255)::integer);
  b := set_byte(b, p_index * 4 + 1, ((p_piece >> 16) & 255)::integer);
  b := set_byte(b, p_index * 4 + 2, ((p_piece >> 8) & 255)::integer);
  b := set_byte(b, p_index * 4 + 3, (p_piece & 255)::integer);
  return b;
end $$;
revoke all on function public.px_puzzle_set_piece(bytea, integer, bigint) from public, anon, authenticated;

/* ------------------------------------------------------------------ chunks, created the first time they are needed */

-- Slots that stick out of the grid (the last chunk of a row or a column) hold 0xFFFFFFFF and count as locked: nobody can touch them.
create function public.px_puzzle_ensure_chunk(p_id integer) returns void
language plpgsql as $$
declare
  s public.puzzle_settings;
  v_across integer; v_cc integer; v_cr integer;
begin
  if exists (select 1 from public.puzzle_chunks where id = p_id) then return; end if;
  select * into s from public.puzzle_settings where id = 1;
  v_across := (s.pw + s.chunk - 1) / s.chunk;
  if p_id < 0 or p_id >= v_across * ((s.ph + s.chunk - 1) / s.chunk) then raise exception 'no such chunk'; end if;
  v_cc := p_id % v_across; v_cr := p_id / v_across;
  insert into public.puzzle_chunks (id, pieces, locked)
  select p_id,
         string_agg(int4send(case when g.col < s.pw and g.row < s.ph then public.px_puzzle_initial_piece(s.seed, s.pw::bigint * s.ph, (g.row * s.pw + g.col)::bigint)::integer else -1 end), ''::bytea order by g.i),
         string_agg(case when g.col < s.pw and g.row < s.ph then '\x00'::bytea else '\x01'::bytea end, ''::bytea order by g.i)
    from (select i, v_cc * s.chunk + (i % s.chunk) as col, v_cr * s.chunk + (i / s.chunk) as row from generate_series(0, s.chunk * s.chunk - 1) i) g
  on conflict (id) do nothing;
end $$;
revoke all on function public.px_puzzle_ensure_chunk(integer) from public, anon, authenticated;

-- What the server needs to show some chunks: id, version, pieces, locked (created on the way if need be).
create function public.px_puzzle_chunks(p_ids integer[]) returns table (id integer, version integer, pieces bytea, locked bytea)
language plpgsql as $$
declare v integer;
begin
  foreach v in array (select array_agg(distinct x order by x) from unnest(p_ids) x) loop perform public.px_puzzle_ensure_chunk(v); end loop;
  return query select c.id, c.version, c.pieces, c.locked from public.puzzle_chunks c where c.id = any (p_ids) order by c.id;
end $$;
revoke all on function public.px_puzzle_chunks(integer[]) from public, anon, authenticated;

/* ------------------------------------------------------------------ the swap */

-- Swaps the pieces lying in slots p_a and p_b, if the player saw them right (p_expect_*: the piece ids the player believes are there).
-- Never raises for a "normal" refusal; the answer's `status` says what happened:
--   ok        done: the move is spent, a piece that landed at its place is locked
--   stale     what the player saw is out of date (somebody moved first): nothing is spent, the current pieces are returned
--   locked    one of the two pieces is already at its place: it can no longer move
--   no_moves  neither a free move today nor a paid one
--   closed    the puzzle is not open
--   invalid   out-of-range or identical slots
create function public.px_puzzle_swap(p_user uuid, p_a integer, p_b integer, p_expect_a bigint, p_expect_b bigint) returns jsonb
language plpgsql as $$
declare
  s public.puzzle_settings;
  pl public.puzzle_players;
  v_m bigint;
  v_today date := (now() at time zone 'utc')::date;
  v_across integer;
  v_ca integer; v_cb integer; v_ia integer; v_ib integer;
  v_pa bytea; v_pb bytea; v_la bytea; v_lb bytea; v_va integer; v_vb integer;
  v_cur_a bigint; v_cur_b bigint;
  v_lock_a boolean; v_lock_b boolean; v_n integer;
  v_free boolean; v_total bigint; v_shard smallint := floor(random() * 16)::smallint;
begin
  select * into s from public.puzzle_settings where id = 1;
  if s.status <> 'open' then return jsonb_build_object('status', 'closed'); end if;
  v_m := s.pw::bigint * s.ph;
  if p_a is null or p_b is null or p_a = p_b or p_a < 0 or p_b < 0 or p_a >= v_m or p_b >= v_m or p_expect_a is null or p_expect_b is null then
    return jsonb_build_object('status', 'invalid');
  end if;

  -- 1. the player: locked first, so that one player's moves go one at a time and each is paid for once
  insert into public.puzzle_players (user_id) values (p_user) on conflict (user_id) do nothing;
  select * into pl from public.puzzle_players where user_id = p_user for update;
  v_free := pl.free_day is distinct from v_today;
  if not v_free and pl.paid_moves < 1 then return jsonb_build_object('status', 'no_moves'); end if;

  -- 2. the chunks, created if need be, then locked in ascending order (so that two swaps never wait for each other in a circle)
  v_across := (s.pw + s.chunk - 1) / s.chunk;
  v_ca := ((p_a / s.pw) / s.chunk) * v_across + ((p_a % s.pw) / s.chunk);
  v_cb := ((p_b / s.pw) / s.chunk) * v_across + ((p_b % s.pw) / s.chunk);
  v_ia := (((p_a / s.pw) % s.chunk) * s.chunk) + ((p_a % s.pw) % s.chunk);
  v_ib := (((p_b / s.pw) % s.chunk) * s.chunk) + ((p_b % s.pw) % s.chunk);
  perform public.px_puzzle_ensure_chunk(v_ca);
  perform public.px_puzzle_ensure_chunk(v_cb);
  perform 1 from public.puzzle_chunks where id in (v_ca, v_cb) order by id for update;
  select pieces, locked, version into v_pa, v_la, v_va from public.puzzle_chunks where id = v_ca;
  select pieces, locked, version into v_pb, v_lb, v_vb from public.puzzle_chunks where id = v_cb;

  v_cur_a := public.px_puzzle_piece_at(v_pa, v_ia);
  v_cur_b := public.px_puzzle_piece_at(v_pb, v_ib);

  -- 3. what the player may do
  if get_byte(v_la, v_ia) = 1 or get_byte(v_lb, v_ib) = 1 then
    return jsonb_build_object('status', 'locked', 'piece_a', v_cur_a, 'piece_b', v_cur_b, 'chunk_a', v_ca, 'chunk_b', v_cb, 'version_a', v_va, 'version_b', v_vb);
  end if;
  if v_cur_a <> p_expect_a or v_cur_b <> p_expect_b then
    return jsonb_build_object('status', 'stale', 'piece_a', v_cur_a, 'piece_b', v_cur_b, 'chunk_a', v_ca, 'chunk_b', v_cb, 'version_a', v_va, 'version_b', v_vb);
  end if;

  -- 4. the swap, and which of the two pieces is now at its place (the piece that belongs in slot x is P(x))
  v_lock_a := (v_cur_b = public.px_puzzle_perm('P:' || s.seed, v_m, p_a::bigint, false));
  v_lock_b := (v_cur_a = public.px_puzzle_perm('P:' || s.seed, v_m, p_b::bigint, false));
  v_pa := public.px_puzzle_set_piece(v_pa, v_ia, v_cur_b);
  if v_ca = v_cb then
    v_pa := public.px_puzzle_set_piece(v_pa, v_ib, v_cur_a);
    if v_lock_a then v_la := set_byte(v_la, v_ia, 1); end if;
    if v_lock_b then v_la := set_byte(v_la, v_ib, 1); end if;
    update public.puzzle_chunks set pieces = v_pa, locked = v_la, version = version + 1, updated_at = now() where id = v_ca;
    v_va := v_va + 1; v_vb := v_va;
  else
    v_pb := public.px_puzzle_set_piece(v_pb, v_ib, v_cur_a);
    if v_lock_a then v_la := set_byte(v_la, v_ia, 1); end if;
    if v_lock_b then v_lb := set_byte(v_lb, v_ib, 1); end if;
    update public.puzzle_chunks set pieces = v_pa, locked = v_la, version = version + 1, updated_at = now() where id = v_ca;
    update public.puzzle_chunks set pieces = v_pb, locked = v_lb, version = version + 1, updated_at = now() where id = v_cb;
    v_va := v_va + 1; v_vb := v_vb + 1;
  end if;

  -- 5. the move is paid (the free one first), counted and logged
  v_n := (case when v_lock_a then 1 else 0 end) + (case when v_lock_b then 1 else 0 end);
  update public.puzzle_players
     set free_day = case when v_free then v_today else free_day end,
         paid_moves = case when v_free then paid_moves else paid_moves - 1 end,
         swaps = swaps + 1, placed = placed + v_n, last_move_at = now()
   where user_id = p_user
   returning * into pl;
  update public.puzzle_counters set swaps = swaps + 1, locked = locked + v_n where shard = v_shard;   -- the shard is drawn once (random() in a WHERE is drawn per row)
  insert into public.puzzle_moves (user_id, slot_a, slot_b, piece_a, piece_b, locked_a, locked_b, paid)
  values (p_user, p_a, p_b, v_cur_a, v_cur_b, v_lock_a, v_lock_b, not v_free);

  -- 6. finished?
  if v_n > 0 then
    select sum(locked) into v_total from public.puzzle_counters;
    if v_total >= v_m then update public.puzzle_settings set status = 'complete' where id = 1; end if;
  end if;

  return jsonb_build_object('status', 'ok', 'piece_a', v_cur_b, 'piece_b', v_cur_a, 'locked_a', v_lock_a, 'locked_b', v_lock_b,
    'chunk_a', v_ca, 'chunk_b', v_cb, 'version_a', v_va, 'version_b', v_vb,
    'free_available', false, 'paid_moves', pl.paid_moves);
end $$;
revoke all on function public.px_puzzle_swap(uuid, integer, integer, bigint, bigint) from public, anon, authenticated;

/* ------------------------------------------------------------------ a player's moves, as the screen shows them */

create function public.px_puzzle_balance(p_user uuid) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'free_available', coalesce((select pl.free_day is distinct from (now() at time zone 'utc')::date from public.puzzle_players pl where pl.user_id = p_user), true),
    'paid_moves',     coalesce((select pl.paid_moves from public.puzzle_players pl where pl.user_id = p_user), 0),
    'swaps',          coalesce((select pl.swaps from public.puzzle_players pl where pl.user_id = p_user), 0),
    'placed',         coalesce((select pl.placed from public.puzzle_players pl where pl.user_id = p_user), 0))
$$;
revoke all on function public.px_puzzle_balance(uuid) from public, anon, authenticated;
