import { expect, request as pwRequest, test, type Page } from "@playwright/test";
import pg from "pg";
import { makeBoard, slotCount } from "../../src/lib/puzzle/config";

/**
 * The planetary puzzle, in a real browser: the board opens, a player swaps two pieces by clicking them, and a piece that lands at its place is locked
 * and counted. The puzzle's state lives in the database; this file empties it first (the specs run one after the other, and nobody else uses it).
 */
const BASE = `http://localhost:${process.env.E2E_PORT ?? "3100"}`;

async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const admin = process.env.TEST_PG_ADMIN_URL ?? "postgres://pixel:pixel@127.0.0.1:54329/postgres";
  const c = new pg.Client({ connectionString: admin.replace(/\/[^/]*$/, "/pixelworld_e2e") });
  await c.connect();
  try { return (await c.query(text, params)).rows as T[]; } finally { await c.end(); }
}
async function resetPuzzle() {
  await sql("truncate public.puzzle_chunks, public.puzzle_players, public.puzzle_moves");
  await sql("update public.puzzle_counters set swaps = 0, locked = 0");
  await sql("update public.puzzle_settings set status = 'open' where id = 1");
}
/** The number of pieces of the board, written as the screen writes it ("10,240"). */
async function pieceCount() {
  const [s] = await sql<{ pw: number; ph: number }>("select pw, ph from public.puzzle_settings where id = 1");
  return { n: s!.pw * s!.ph, text: (s!.pw * s!.ph).toLocaleString("en-US") };
}
async function params() {
  const [s] = await sql<{ seed: string; pw: number; ph: number; n: number; chunk: number }>("select seed, pw, ph, n, chunk from public.puzzle_settings where id = 1");
  return { ...s!, board: makeBoard(s!) };
}

type Dbg = { debugSlot(slot: number): { x: number; y: number; piece: number; locked: boolean }; goTo(x: number, y: number, side?: number): void; piecesMode: boolean };
const slotInfo = (page: Page, slot: number) => page.evaluate((s) => (window as unknown as { __puzzle: Dbg }).__puzzle.debugSlot(s), slot);
const goTo = (page: Page, x: number, y: number, side = 90) => page.evaluate(([a, b, c]) => (window as unknown as { __puzzle: Dbg }).__puzzle.goTo(a!, b!, c), [x, y, side]);
async function clickSlot(page: Page, slot: number) {
  const box = (await page.getByTestId("puzzle-canvas").boundingBox())!, s = await slotInfo(page, slot);
  await page.mouse.click(box.x + s.x, box.y + s.y);
}
async function openBoard(page: Page, locale = "en") {
  await page.goto(`/${locale}/puzzle`);
  await expect(page.getByTestId("puzzle-canvas")).toHaveAttribute("data-ready", "1", { timeout: 30_000 });
  if (await page.getByTestId("puzzle-how").isVisible().catch(() => false)) await page.getByTestId("puzzle-how-start").click();
}
async function signIn(page: Page, email: string) {
  expect((await page.request.post("/api/dev/login", { data: { email, username: email.split("@")[0] } })).ok()).toBeTruthy();
}

test.describe.configure({ mode: "serial" });
test.beforeAll(resetPuzzle);

test.describe("the world puzzle", () => {
  test("opens on the whole picture, then on the pieces; a visitor is asked to sign in", async ({ page }) => {
    await openBoard(page);
    const canvas = page.getByTestId("puzzle-canvas");
    await expect(canvas).toHaveAttribute("data-mode", "overview");                         // the whole world, in one image
    await expect(page.getByTestId("puzzle-progress-text")).toContainText(`0 of ${(await pieceCount()).text} pieces in place`);
    await expect(page.getByTestId("puzzle-signin")).toBeVisible();                          // a visitor can look, not play
    await page.getByTestId("puzzle-goto").selectOption("paris");
    await expect(canvas).toHaveAttribute("data-mode", "pieces");
    await page.getByTestId("puzzle-fit").click();
    await expect(canvas).toHaveAttribute("data-mode", "overview");
  });

  test("the rules open the first time and stay closed afterwards", async ({ page }) => {
    await page.goto("/en/puzzle");
    await expect(page.getByTestId("puzzle-how")).toBeVisible({ timeout: 30_000 });
    await page.getByTestId("puzzle-how-start").click();
    await expect(page.getByTestId("puzzle-how")).toBeHidden();
    await page.reload();
    await expect(page.getByTestId("puzzle-canvas")).toHaveAttribute("data-ready", "1", { timeout: 30_000 });
    await expect(page.getByTestId("puzzle-how")).toBeHidden();
    await page.getByTestId("puzzle-how-open").click();
    await expect(page.getByTestId("puzzle-how")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("puzzle-how")).toBeHidden();
  });

  test("a player swaps two pieces by clicking them; the free move is spent for the day", async ({ page }) => {
    await signIn(page, "swapper@example.test");
    await openBoard(page);
    await expect(page.getByTestId("puzzle-free")).toHaveAttribute("data-free", "1");
    const { pw, board } = await params();
    const a = 30 * pw + 30, b = a + 1;
    await goTo(page, 30.5 * 16, 30.5 * 16);
    await expect.poll(async () => (await slotInfo(page, b)).piece, { timeout: 20_000 }).toBeGreaterThanOrEqual(0);
    expect((await slotInfo(page, a)).piece).toBe(board.initialPiece(a));
    await clickSlot(page, a);
    await expect(page.getByTestId("puzzle-canvas")).toHaveAttribute("data-selected", String(a));
    await clickSlot(page, b);
    await expect(page.getByTestId("puzzle-toast")).toBeVisible();
    await expect.poll(async () => (await slotInfo(page, a)).piece).toBe(board.initialPiece(b));
    expect((await slotInfo(page, b)).piece).toBe(board.initialPiece(a));
    await expect(page.getByTestId("puzzle-free")).toHaveAttribute("data-free", "0");
    await expect(page.getByTestId("puzzle-canvas")).toHaveAttribute("data-selected", "");
    expect(Number((await sql("select count(*) as n from public.puzzle_moves"))[0]!.n)).toBe(1);
    // nothing left for today: a second swap is refused with a clear message and moves nothing
    await clickSlot(page, a + 2); await clickSlot(page, a + 3);
    await expect(page.getByTestId("puzzle-toast")).toHaveAttribute("data-code", "noMoves");
    expect(Number((await sql("select count(*) as n from public.puzzle_moves"))[0]!.n)).toBe(1);
  });

  test("a piece that lands at its place is locked, counted, and cannot be picked up again", async ({ page }) => {
    const { pw, ph, seed, chunk, board } = await params();
    const m = slotCount({ pw, ph });
    // somebody else already moved the piece that belongs at `a` next to it (the database does the same as the game would)
    let a = 50 * pw + 50, hit = -1;
    for (let k = 0; k < 20 && hit < 0; k++) {
      a = (50 + k) * pw + 50;
      hit = Array.from({ length: m }, (_, s) => s).find((s) => board.initialPiece(s) === board.pieceFor(a)) ?? -1;
      if (hit === a + 1 || hit === a || (hit >= 0 && Math.abs(hit - a) < 3)) hit = -1;
    }
    expect(hit).toBeGreaterThanOrEqual(0);
    const helper = await pwRequest.newContext({ baseURL: BASE });
    await helper.post("/api/dev/login", { data: { email: "helper@example.test", username: "helper" } });
    const helperId = (await sql<{ id: string }>("select id from auth.users where email = 'helper@example.test'"))[0]!.id;
    await sql("insert into public.puzzle_players (user_id, paid_moves) values ($1, 5) on conflict (user_id) do update set paid_moves = 5", [helperId]);
    const n = a + 1;
    const r = await sql<{ r: { status: string } }>("select public.px_puzzle_swap($1, $2, $3, $4, $5) as r", [helperId, hit, n, board.initialPiece(hit), board.initialPiece(n)]);
    expect(r[0]!.r.status).toBe("ok");
    void seed; void chunk;

    await signIn(page, "lucky@example.test");
    await openBoard(page);
    await goTo(page, (a % pw + 1) * 16, Math.floor(a / pw) * 16 + 8);
    await expect.poll(async () => (await slotInfo(page, n)).piece, { timeout: 20_000 }).toBe(board.pieceFor(a));
    await clickSlot(page, a);
    await clickSlot(page, n);
    await expect(page.getByTestId("puzzle-toast")).toHaveAttribute("data-code", "placed");
    await expect(page.getByTestId("puzzle-progress-text")).toContainText(`1 of ${(await pieceCount()).text}`);
    await expect.poll(async () => (await slotInfo(page, a)).locked).toBe(true);
    expect((await slotInfo(page, a)).piece).toBe(board.pieceFor(a));
    // a locked piece cannot be picked up
    await page.waitForTimeout(500);
    await clickSlot(page, a);
    await expect(page.getByTestId("puzzle-toast")).toHaveAttribute("data-code", "locked");
    await expect(page.getByTestId("puzzle-canvas")).toHaveAttribute("data-selected", "");
    // and the score shows on the leaderboard (real rows only)
    await page.getByTestId("puzzle-board-open").click();
    await expect(page.getByTestId("puzzle-board-players")).toContainText("lucky");
  });

  test("the numbers are true: the state route counts what the database holds", async ({ request }) => {
    const j = await (await request.get("/api/puzzle/state")).json();
    const [c] = await sql<{ n: string }>("select coalesce(sum(locked), 0) as n from public.puzzle_counters");
    expect(j.locked).toBe(Number(c!.n));
    expect(j.pieces).toBe((await pieceCount()).n);
    expect(JSON.stringify(j)).not.toMatch(/seed/i);                                       // the secret never leaves the server
  });

  test("the browser is never told where a piece belongs", async ({ request }) => {
    const j = await (await request.get("/api/puzzle/chunks?ids=0,1")).json();
    const keys = new Set<string>();
    const walk = (o: unknown) => { if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) { keys.add(k); walk(v); } };
    walk(j);
    expect([...keys].filter((k) => /home|belong|target|answer|correct/i.test(k))).toEqual([]);
    // an unplaced piece's colour is not served either: its sprite is grey (the atlas of a fresh chunk has no colour)
    expect(j.chunks[0].l).toMatch(/^0{256}$/);
  });

  test("an administrator can preview the finished picture; nobody else can, and the game itself is not touched", async ({ page, request }) => {
    const { board, pw } = await params();
    const state = () => sql<{ swaps: string; locked: string; chunks: string }>("select (select coalesce(sum(swaps), 0) from public.puzzle_counters) as swaps, (select coalesce(sum(locked), 0) from public.puzzle_counters) as locked, (select count(*) from public.puzzle_chunks) as chunks");
    const before = (await state())[0];
    // a visitor and an ordinary player are refused, by the server
    expect([401, 403]).toContain((await request.get("/api/puzzle/chunks?ids=0&preview=1")).status());
    await signIn(page, "plain-preview@example.test");
    for (const u of ["/api/puzzle/chunks?ids=0&preview=1", "/api/puzzle/atlas/0?v=0&preview=1", "/api/puzzle/overview?preview=1"]) expect((await page.request.get(u)).status(), u).toBe(403);
    await openBoard(page);
    await expect(page.getByTestId("puzzle-preview")).toHaveCount(0);                      // no button for a player
    // the administrator
    expect((await page.request.post("/api/dev/login", { data: { email: "boss-preview@example.test", username: "bosspreview", role: "admin" } })).ok()).toBeTruthy();
    await openBoard(page);
    await page.getByTestId("puzzle-preview").click();
    await expect(page.getByTestId("puzzle-preview-banner")).toBeVisible();
    const slot = 30 * pw + 70;
    await goTo(page, (slot % pw) * 16 + 8, Math.floor(slot / pw) * 16 + 8);
    await expect.poll(async () => (await slotInfo(page, slot)).piece, { timeout: 20_000 }).toBe(board.pieceFor(slot)); // every piece is at its place...
    expect((await slotInfo(page, slot)).locked).toBe(true);                                // ...and shown in colour
    await clickSlot(page, slot);                                                           // a click picks nothing: it is a picture
    await expect(page.getByTestId("puzzle-canvas")).toHaveAttribute("data-selected", "");
    // back to the game: the real board, which preview never touched
    await page.getByTestId("puzzle-preview").click();
    await expect(page.getByTestId("puzzle-preview-banner")).toHaveCount(0);
    await expect.poll(async () => (await slotInfo(page, slot)).locked, { timeout: 20_000 }).toBe(false);
    const after = (await state())[0];
    expect(after).toEqual(before);
  });
});
