-- The puzzle's world becomes the planisphere (migration 32).
--
-- Migration 31 sized the prototype for a map of western Europe (99 × 92 pieces). The prototype's picture is now the whole world, in the projection of the
-- site's own map: 128 × 80 pieces of 16 × 16 pixels (10 240 pieces, 8 × 5 chunks). The numbering of the places depends on the size, so the game that had
-- begun on the old size is closed and started again: chunks and move log are emptied, the world counters go back to zero, and a NEW secret seed is drawn
-- (the shuffle of the old board is never reused). What a player paid for is kept (`paid_moves`), as is the day the free move was used; only the scores
-- (`swaps`, `placed`) start again. This is a test-site reset: nothing outside the puzzle is touched.
--
-- To undo: there is nothing to undo, the old game was a prototype; to change the size again, empty `puzzle_chunks` first (the guard trigger says so).

delete from public.puzzle_moves;
delete from public.puzzle_chunks;
update public.puzzle_counters set swaps = 0, locked = 0;
update public.puzzle_players set swaps = 0, placed = 0, last_move_at = null;

alter table public.puzzle_settings alter column pw set default 128, alter column ph set default 80;
update public.puzzle_settings
   set pw = 128, ph = 80,
       seed = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
