"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { PuzzleEngine, type UiState } from "./engine";

interface Board { players: { username: string; country: string | null; placed: number; swaps: number }[]; countries: { country: string; placed: number; players: number }[] }
const SEEN = "hieropix-puzzle-how";

/** The board and its controls. The canvas is drawn by the engine (engine.ts); this file is the buttons, the counters and the messages around it. */
export function PuzzleGame() {
  const t = useTranslations("puzzle");
  const locale = useLocale();
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), engine = useRef<PuzzleEngine | null>(null);
  const [ui, setUi] = useState<UiState | null>(null);
  const [how, setHow] = useState(false);
  const [board, setBoard] = useState<Board | null | "closed">("closed");

  useEffect(() => {
    const e = new PuzzleEngine(canvas.current!, setUi);
    engine.current = e;
    if (process.env.NEXT_PUBLIC_DEV_AUTH === "true") (window as unknown as { __puzzle?: PuzzleEngine }).__puzzle = e; // for the end-to-end tests (development builds only)
    const resize = () => { const b = box.current!; e.setSize(b.clientWidth, b.clientHeight, window.devicePixelRatio || 1); };
    const ro = new ResizeObserver(resize); ro.observe(box.current!); resize();
    // the rules open by themselves the first time (once the board is there)
    void e.start().then(() => { try { if (!localStorage.getItem(SEEN)) setHow(true); } catch { setHow(true); } });
    return () => { ro.disconnect(); e.destroy(); engine.current = null; };
  }, []);

  // the messages leave by themselves
  useEffect(() => {
    if (!ui?.toast) return;
    const id = window.setTimeout(() => engine.current?.clearToast(), 5200);
    return () => clearTimeout(id);
  }, [ui?.toast]);

  const closeHow = useCallback(() => { setHow(false); try { localStorage.setItem(SEEN, "1"); } catch { /* private mode */ } canvas.current?.focus(); }, []);
  const openBoard = useCallback(async () => {
    if (board !== "closed") { setBoard("closed"); return; }
    setBoard(null);
    try { setBoard(await (await fetch("/api/puzzle/leaderboard")).json() as Board); } catch { setBoard({ players: [], countries: [] }); }
  }, [board]);

  const info = ui?.info, me = ui?.me;
  const num = (n: number) => new Intl.NumberFormat(locale).format(n);
  const region = new Intl.DisplayNames([locale], { type: "region" });
  const pct = info ? Math.min(100, (info.locked / info.pieces) * 100) : 0;
  const hint = !info ? null : !ui!.piecesMode ? t("hint.far") : ui!.selected !== null ? t("hint.selected") : t("hint.pick");

  return (
    <div ref={box} className="absolute inset-0 overflow-hidden bg-paper" data-testid="puzzle">
      <canvas ref={canvas} tabIndex={0} role="application" aria-label={t("canvasLabel")} data-testid="puzzle-canvas"
        data-mode={ui?.piecesMode ? "pieces" : "overview"} data-selected={ui?.selected ?? ""} data-ready={info ? "1" : "0"}
        className="block h-full w-full touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-cobalt" style={{ cursor: ui?.piecesMode ? "pointer" : "zoom-in" }} />

      {!info && !ui?.failed && <p className="pointer-events-none absolute inset-0 grid place-items-center text-ink-soft" role="status">{t("loading")}</p>}
      {ui?.failed && <p className="card absolute left-1/2 top-1/3 w-[min(92vw,26rem)] -translate-x-1/2 p-6 text-center text-ink-soft" role="alert" data-testid="puzzle-failed">{t(ui.failed)}</p>}

      {info && ui && (
        <>
          <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-col items-start gap-2 sm:flex-row sm:items-start sm:justify-between">
          {/* progress */}
          <div className="px-card w-full max-w-[17rem] p-3 max-sm:max-w-[13.5rem] max-sm:p-2.5" data-testid="puzzle-progress">
            <p className="eyebrow !text-base">{t("title")}</p>
            <div className="mt-2 h-2 overflow-hidden rounded-sm bg-sky-2" role="progressbar" aria-valuemin={0} aria-valuemax={info.pieces} aria-valuenow={info.locked} aria-label={t("progress", { placed: num(info.locked), total: num(info.pieces) })}>
              <div className="h-full bg-signal" style={{ width: `${Math.max(pct, info.locked > 0 ? 1 : 0)}%` }} />
            </div>
            <p className="mt-1.5 text-sm font-semibold text-ink" data-testid="puzzle-progress-text">{t("progress", { placed: num(info.locked), total: num(info.pieces) })}</p>
            <p className="text-xs text-ink-faint max-sm:hidden">{t("stats", { players: info.players, swaps: info.swaps })}</p>
          </div>

          {/* the player's moves */}
          <div className="px-card pointer-events-auto w-full max-w-[16rem] p-3 text-sm max-sm:max-w-[13.5rem] max-sm:p-2.5 sm:ml-auto" data-testid="puzzle-moves">
            {me?.signedIn ? (
              <>
                <p className="eyebrow !text-base">{t("moves.title")}</p>
                <p className={`mt-1.5 font-semibold ${me.free_available ? "text-mint" : "text-ink-soft"}`} data-testid="puzzle-free" data-free={me.free_available ? "1" : "0"}>{me.free_available ? t("moves.freeReady") : t("moves.freeUsed")}</p>
                {(me.paid_moves ?? 0) > 0 && <p className="mt-1 text-signal" data-testid="puzzle-paid">{t("moves.paid", { count: me.paid_moves ?? 0 })}</p>}
                {(me.placed ?? 0) > 0 && <p className="mt-1 text-xs text-ink-faint">{t("moves.mine", { count: me.placed ?? 0 })}</p>}
                {me.emailConfirmed === false && <p className="mt-1 text-xs text-warn">{t("verifyEmail")}</p>}
              </>
            ) : (
              <>
                <p className="text-ink-soft">{t("signInToPlay")}</p>
                <a className="btn btn-primary btn-sm mt-2 w-full" href={`/auth/sign-in?next=${encodeURIComponent(`/${locale}/puzzle`)}`} data-testid="puzzle-signin">{t("signIn")}</a>
              </>
            )}
          </div>
          </div>

          <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-col gap-2">
        {board !== "closed" && (
          <div className="card pointer-events-auto max-h-[45dvh] w-[min(92vw,22rem)] self-start overflow-auto p-4" role="region" aria-label={t("board.title")} data-testid="puzzle-board">
            <p className="eyebrow !text-base">{t("board.title")}</p>
            {board === null ? <p className="mt-2 text-sm text-ink-soft">…</p> : board.players.length === 0 ? <p className="mt-2 text-sm text-ink-soft" data-testid="puzzle-board-empty">{t("board.empty")}</p> : (
              <>
                <h3 className="mt-3 text-sm font-bold">{t("board.players")}</h3>
                <ol className="mt-1 space-y-1 text-sm" data-testid="puzzle-board-players">
                  {board.players.map((p, i) => <li key={p.username} className="flex justify-between gap-3"><span className="min-w-0 truncate"><span className="pixel-num text-ink-faint">{i + 1}.</span> {p.username}{p.country ? ` · ${region.of(p.country) ?? p.country}` : ""}</span><span className="pixel-num shrink-0 text-signal">{t("board.placed", { count: p.placed })}</span></li>)}
                </ol>
                {board.countries.length > 0 && (
                  <>
                    <h3 className="mt-3 text-sm font-bold">{t("board.countries")}</h3>
                    <ol className="mt-1 space-y-1 text-sm">
                      {board.countries.map((c, i) => <li key={c.country} className="flex justify-between gap-3"><span className="min-w-0 truncate"><span className="pixel-num text-ink-faint">{i + 1}.</span> {region.of(c.country) ?? c.country}</span><span className="pixel-num shrink-0 text-signal">{t("board.placed", { count: c.placed })}</span></li>)}
                    </ol>
                  </>
                )}
              </>
            )}
          </div>
        )}
          {/* a word about the state of the puzzle, a hint, and the news of the last move */}
          <div className="pointer-events-none flex flex-col items-center gap-2">
            {info.status !== "open" && <p className="card px-4 py-2 text-center text-sm text-signal" data-testid="puzzle-status">{t(`status.${info.status}`)}</p>}
            {ui.toast && <p key={ui.toast.id} role="status" className={`card px-4 py-2 text-center text-sm font-semibold ${ui.toast.kind === "error" ? "text-danger" : ui.toast.kind === "ok" ? "text-mint" : "text-ink"}`} data-testid="puzzle-toast" data-code={ui.toast.code}>{t(`toast.${ui.toast.code}`, { count: ui.toast.n ?? 0 })}</p>}
            {ui.preview && <p className="card px-4 py-2 text-center text-sm font-semibold text-signal-strong" data-testid="puzzle-preview-banner">{t("preview.banner")}</p>}
            {!ui.toast && !ui.preview && hint && info.status === "open" && <p className="rounded-md bg-paper/80 px-3 py-1.5 text-center text-xs text-ink-soft" data-testid="puzzle-hint">{hint}</p>}
          </div>
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => engine.current?.zoomBy(1.5)} aria-label={t("controls.zoomIn")} data-testid="puzzle-zoom-in"><span aria-hidden className="text-lg font-bold leading-none">+</span></button>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => engine.current?.zoomBy(1 / 1.5)} aria-label={t("controls.zoomOut")} data-testid="puzzle-zoom-out"><span aria-hidden className="text-lg font-bold leading-none">−</span></button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => engine.current?.fit()} data-testid="puzzle-fit">{t("controls.fit")}</button>
            <label className="sr-only" htmlFor="puzzle-goto">{t("controls.goTo")}</label>
            <select id="puzzle-goto" className="h-9 max-w-[11rem] cursor-pointer rounded-md bg-paper-2 px-3 text-sm font-semibold text-ink shadow-[inset_0_0_0_1.5px_var(--color-line)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-cobalt" value="" data-testid="puzzle-goto"
              onChange={(e) => { const p = info.places.find((x) => x.id === e.target.value); if (p) engine.current?.goTo(p.x, p.y); }}>
              <option value="">{t("controls.goTo")}</option>
              {info.places.map((p) => <option key={p.id} value={p.id}>{t(`places.${p.id}`)}</option>)}
            </select>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setHow(true)} data-testid="puzzle-how-open">{t("controls.how")}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={openBoard} aria-expanded={board !== "closed"} data-testid="puzzle-board-open">{t("controls.board")}</button>
            {me?.staff && <button type="button" className={`btn btn-sm ${ui.preview ? "btn-primary" : "btn-ghost"}`} onClick={() => engine.current?.setPreview(!ui.preview)} aria-pressed={ui.preview} data-testid="puzzle-preview">{ui.preview ? t("preview.close") : t("preview.open")}</button>}
          </div>
          </div>
        </>
      )}

      {how && <HowTo onClose={closeHow} />}
    </div>
  );
}

function HowTo({ onClose }: { onClose: () => void }) {
  const t = useTranslations("puzzle.how");
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="absolute inset-0 z-20 grid place-items-center bg-paper/70 p-4 backdrop-blur-sm" data-testid="puzzle-how">
      <div role="dialog" aria-modal="true" aria-labelledby="puzzle-how-title" className="px-card w-[min(94vw,32rem)] p-6">
        <h2 id="puzzle-how-title" className="eyebrow">{t("title")}</h2>
        <p className="mt-3 text-ink-soft">{t("intro")}</p>
        <ol className="mt-4 space-y-3 text-sm text-ink">
          {(["s1", "s2", "s3", "s4"] as const).map((k, i) => <li key={k} className="flex gap-3"><span className="pixel-num grid h-6 w-6 shrink-0 place-items-center bg-signal text-paper" aria-hidden>{i + 1}</span><span>{t(k)}</span></li>)}
        </ol>
        <div className="mt-5 flex justify-end gap-2">
          <button ref={button} type="button" className="btn btn-primary" onClick={onClose} data-testid="puzzle-how-start">{t("start")}</button>
        </div>
      </div>
    </div>
  );
}
