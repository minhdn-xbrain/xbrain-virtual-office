import { useEffect, useRef, useState } from 'react';
import type { EconomyCommandResult } from '../../../../kernel/ports/officeSave';
import type { MiniGameId } from '../../../../kernel/types/activity';
import type { GameInput, GameSessionView } from '../../../../kernel/types/gameSession';
import { useMinigamesStore } from '../store/useMinigamesStore';

export type CompleteGame = (id: string) => Promise<EconomyCommandResult>;

export function useGameTable<K extends MiniGameId>(gameId: K, onComplete: CompleteGame) {
  const openGame = useMinigamesStore((state) => state.openGame);
  const [game, setGame] = useState<Extract<GameSessionView, { gameId: K }>>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [restart, setRestart] = useState(0);
  const [claimRetry, setClaimRetry] = useState(0);
  const current = useRef<GameSessionView>(undefined);
  const table = useRef<ReturnType<typeof openGame>>(undefined);
  const request = useRef<object>(undefined);
  const queuedInput = useRef<GameInput>(undefined);
  const attempt = useRef<{ input: GameInput; sequence: number }>(undefined);
  const mount = useRef<object>(undefined);
  const startKey = useRef<{ restart: number; key: string }>(undefined);
  const claim = useRef<string>(undefined);
  const complete = useRef(onComplete);
  complete.current = onComplete;

  const fail = (error: unknown) => setError(error instanceof Error ? error.message : 'Không thể kết nối trò chơi.');

  useEffect(() => {
    const generation = {};
    mount.current = generation;
    request.current = undefined;
    attempt.current = undefined;
    queuedInput.current = undefined;
    current.current = undefined;
    claim.current = undefined;
    setGame(undefined);
    setError(undefined);
    setBusy(true);
    if (startKey.current?.restart !== restart) startKey.current = { restart, key: crypto.randomUUID() };
    try {
      const next = (table.current = openGame(gameId, startKey.current.key, restart === 0));
      void next
        .start()
        .catch(() => next.start())
        .then((view) => {
          if (mount.current !== generation) return;
          if (view.gameId !== gameId) throw new Error('Ván chơi không hợp lệ.');
          current.current = view;
          setGame(view as Extract<GameSessionView, { gameId: K }>);
        })
        .catch((error) => {
          if (mount.current === generation) fail(error);
        })
        .finally(() => {
          if (mount.current === generation) setBusy(false);
        });
    } catch (error) {
      fail(error);
      setBusy(false);
    }
    return () => {
      mount.current = undefined;
    };
  }, [gameId, openGame, restart]);

  const play = (input: GameInput) => {
    const view = current.current;
    const active = table.current;
    const generation = mount.current;
    if (!view || view.result || !active || !generation) return;
    if (request.current) {
      if (input.type !== 'poll') queuedInput.current = input;
      return;
    }
    const token = (request.current = {});
    const retrying = attempt.current;
    if (retrying && input.type !== 'poll') queuedInput.current = input;
    const prior = retrying ?? { sequence: view.sequence, input };
    attempt.current = prior;
    let transportFailed = false;
    if (input.type !== 'poll') setError(undefined);
    void active
      .play(view.id, prior.sequence, prior.input)
      .then((next) => {
        if (mount.current !== generation) return;
        if (next.id !== view.id || next.gameId !== gameId || next.sequence < view.sequence) return;
        attempt.current = undefined;
        if (retrying) setError(undefined);
        current.current = next;
        setGame(next as Extract<GameSessionView, { gameId: K }>);
      })
      .catch((error) => {
        if (mount.current !== generation) return;
        // A rejected move can be discarded. A transport failure is retried with the same sequence.
        if (
          typeof error === 'object' &&
          error &&
          'status' in error &&
          Number(error.status) >= 400 &&
          Number(error.status) < 500
        ) {
          attempt.current = undefined;
        } else {
          transportFailed = true;
        }
        fail(error);
      })
      .finally(() => {
        if (mount.current !== generation || request.current !== token) return;
        request.current = undefined;
        const queued = queuedInput.current;
        if (current.current?.result) {
          queuedInput.current = undefined;
        } else if (queued && !attempt.current) {
          queuedInput.current = undefined;
          play(queued);
        } else if (queued && transportFailed && !retrying) {
          // Reconcile the exact failed attempt once before consuming the queued input.
          play({ type: 'poll' });
        }
      });
  };

  const polling = game?.running || (game && 'locked' in game.state && game.state.locked);
  const playRef = useRef(play);
  playRef.current = play;
  useEffect(() => {
    if (!polling) return;
    const timer = window.setInterval(() => playRef.current({ type: 'poll' }), gameId === 'snake' ? 155 : 220);
    return () => window.clearInterval(timer);
  }, [polling, gameId]);

  useEffect(() => {
    if (!game?.result || !table.current?.ranked || claim.current === game.id) return;
    claim.current = game.id;
    const generation = mount.current;
    setBusy(true);
    void complete
      .current(game.id)
      .then((result) => {
        if (mount.current === generation && !result.ok) setError(result.errorVi ?? 'Không thể ghi nhận kết quả.');
      })
      .catch((error) => {
        if (mount.current === generation) fail(error);
      })
      .finally(() => {
        if (mount.current === generation) setBusy(false);
      });
  }, [game?.id, game?.result, claimRetry]);

  return {
    game,
    play,
    busy,
    error,
    restart: () => setRestart((value) => value + 1),
    retry: () => {
      setError(undefined);
      if (current.current?.result) {
        claim.current = undefined;
        setClaimRetry((value) => value + 1);
      } else if (current.current) play({ type: 'poll' });
      else setRestart((value) => value + 1);
    },
  };
}

export function GameTableStatus({ busy, error, retry }: { busy: boolean; error?: string; retry: () => void }) {
  if (busy)
    return (
      <p role="status" className="text-xs text-slate-600">
        Đang xử lý trò chơi…
      </p>
    );
  if (!error) return null;
  return (
    <div role="status" className="flex items-center gap-2 text-xs text-rose-800">
      {error}
      <button type="button" className="rounded border px-2 py-1" onClick={retry}>
        Thử lại
      </button>
    </div>
  );
}
