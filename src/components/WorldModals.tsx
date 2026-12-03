import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Circle,
  ClipboardList,
  Grid3X3,
  Megaphone,
  RotateCcw,
  Trophy,
  X,
} from 'lucide-react';
import { COMPANY_ANNOUNCEMENTS, MEETING_NOTES_A03 } from '../config/officeContent';
import {
  applyGomokuMove,
  checkGomokuWinner,
  createGomokuBoard,
  GOMOKU_SIZE,
  isGomokuDraw,
  selectBotGomokuMove,
  type GomokuBoard,
  type GomokuMove,
} from '../engine/gomoku';
import { useGameStore } from '../store/useGameStore';

function GomokuModal({ onClose }: { onClose: () => void }) {
  const [board, setBoard] = useState<GomokuBoard>(() => createGomokuBoard());
  const [turn, setTurn] = useState<1 | 2>(1);
  const [lastMove, setLastMove] = useState<GomokuMove | null>(null);
  const botTimerRef = useRef<number | null>(null);

  const winResult = useMemo(() => checkGomokuWinner(board), [board]);
  const isDraw = useMemo(() => (winResult ? false : isGomokuDraw(board)), [board, winResult]);
  const isFinished = Boolean(winResult || isDraw);

  const winningSet = useMemo(() => {
    const set = new Set<string>();
    if (winResult) {
      for (const [r, c] of winResult.line) {
        set.add(`${r}-${c}`);
      }
    }
    return set;
  }, [winResult]);

  useEffect(() => {
    return () => {
      if (botTimerRef.current !== null) {
        window.clearTimeout(botTimerRef.current);
      }
    };
  }, []);

  // Trigger tactical heuristic bot turn cleanly after player move
  useEffect(() => {
    if (turn !== 2 || isFinished) return;
    botTimerRef.current = window.setTimeout(() => {
      const botMove = selectBotGomokuMove(board, 2);
      if (botMove) {
        const next = applyGomokuMove(board, botMove.row, botMove.col, 2);
        if (next) {
          setBoard(next);
          setLastMove(botMove);
        }
      }
      setTurn(1);
      botTimerRef.current = null;
    }, 240);

    return () => {
      if (botTimerRef.current !== null) {
        window.clearTimeout(botTimerRef.current);
        botTimerRef.current = null;
      }
    };
  }, [turn, board, isFinished]);

  const handleCellClick = (row: number, col: number) => {
    if (isFinished || turn !== 1) return;
    const next = applyGomokuMove(board, row, col, 1);
    if (!next) return;
    setBoard(next);
    setLastMove({ row, col });
    if (!checkGomokuWinner(next) && !isGomokuDraw(next)) {
      setTurn(2);
    }
  };

  const handleRestart = () => {
    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    setBoard(createGomokuBoard());
    setTurn(1);
    setLastMove(null);
  };

  const statusText = winResult
    ? winResult.winner === 1
      ? 'Chúc mừng! Bạn đã thắng (5 quân liên tiếp)'
      : 'Đồng nghiệp AI đã thắng ván này!'
    : isDraw
      ? 'Hòa cờ! Bàn cờ đã kín chỗ.'
      : turn === 1
        ? 'Lượt của bạn (X — Xanh dương)'
        : 'Đồng nghiệp đang đi nước tiếp theo (O)...';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gomoku-modal-title"
      data-testid="modal-gomoku"
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[468px] rounded-2xl border border-slate-300 bg-[#fbfaf7] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-100 text-teal-800">
              <Grid3X3 className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 id="gomoku-modal-title" className="text-base font-bold text-slate-900">
                Cờ Caro 9×9
              </h2>
              <p className="text-xs text-slate-500">
                Khu giao lưu A06 · Xếp đủ 5 quân liên tiếp để thắng
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="modal-close-button"
            onClick={onClose}
            aria-label="Đóng trò chơi Cờ Caro"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Status Banner */}
        <div className="px-5 pt-3.5">
          <div
            data-testid="gomoku-status"
            className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
              winResult?.winner === 1
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : winResult?.winner === 2
                  ? 'border-rose-300 bg-rose-50 text-rose-800'
                  : isDraw
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            <span className="flex items-center gap-1.5">
              {winResult && <Trophy className="h-3.5 w-3.5 shrink-0" />}
              {statusText}
            </span>
            <span className="font-mono-num shrink-0 text-[11px] text-slate-500">
              X: Bạn · O: Bot
            </span>
          </div>
        </div>

        {/* 9x9 Wooden Board */}
        <div className="flex justify-center px-5 py-4">
          <div
            data-testid="gomoku-board"
            className="grid gap-1 rounded-xl border-2 border-[#a87c4f] bg-[#d8b484] p-2 shadow-inner"
            style={{ gridTemplateColumns: `repeat(${GOMOKU_SIZE}, minmax(0, 1fr))` }}
          >
            {board.map((rowArr, r) =>
              rowArr.map((cell, c) => {
                const key = `${r}-${c}`;
                const isWinCell = winningSet.has(key);
                const isLast = lastMove?.row === r && lastMove?.col === c;
                return (
                  <button
                    key={key}
                    type="button"
                    data-testid={`gomoku-cell-${r}-${c}`}
                    disabled={isFinished || turn !== 1 || cell !== 0}
                    onClick={() => handleCellClick(r, c)}
                    aria-label={`Ô hàng ${r + 1} cột ${c + 1}${
                      cell === 1 ? ' đã đánh X' : cell === 2 ? ' đã đánh O' : ' trống'
                    }`}
                    className={`flex h-9 w-9 items-center justify-center rounded-md border text-sm font-extrabold transition-colors sm:h-10 sm:w-10 ${
                      isWinCell
                        ? 'border-amber-500 bg-amber-100 ring-2 ring-amber-400'
                        : isLast
                          ? 'border-sky-500 bg-[#f6ecd9]'
                          : 'border-[#c29b6c] bg-[#f2e2c6] hover:bg-[#faf0de]'
                    } disabled:cursor-default`}
                  >
                    {cell === 1 && (
                      <span className="text-[#1d4ed8]" aria-hidden="true">
                        X
                      </span>
                    )}
                    {cell === 2 && (
                      <span className="text-[#c2410c]" aria-hidden="true">
                        O
                      </span>
                    )}
                  </button>
                );
              }),
            )}
          </div>
        </div>

        {/* Footer Controls */}
        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
          <span>Nhấn Esc để quay lại văn phòng</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="gomoku-restart"
              onClick={handleRestart}
              className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 transition-colors hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Chơi lại
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-[#223042] px-3.5 py-1.5 font-semibold text-white transition-colors hover:bg-[#192433]"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Accessible DOM modals for world interactables (zero Drei <Html>).
 * Supports A01 Company Announcements, A03 Meeting Notes, and A06 9x9 Gomoku.
 */
export function WorldModals() {
  const activeModal = useGameStore((s) => s.activeModal);
  const closeActiveModal = useGameStore((s) => s.closeActiveModal);

  useEffect(() => {
    if (!activeModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeActiveModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModal, closeActiveModal]);

  if (!activeModal) return null;

  if (activeModal === 'gomoku') {
    return <GomokuModal onClose={closeActiveModal} />;
  }

  if (activeModal === 'announcements') {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="announcements-modal-title"
        data-testid="modal-announcements"
        className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/45 p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) closeActiveModal();
        }}
      >
        <div className="w-full max-w-[540px] rounded-2xl border border-slate-300 bg-[#fbfaf7] shadow-2xl">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                <Megaphone className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2
                  id="announcements-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  Bảng thông báo công ty
                </h2>
                <p className="text-xs text-slate-500">Khu vực A01 – Lễ tân · Bản tin nội bộ</p>
              </div>
            </div>
            <button
              type="button"
              data-testid="modal-close-button"
              onClick={closeActiveModal}
              aria-label="Đóng bảng thông báo"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="max-h-[65vh] divide-y divide-slate-200/80 overflow-y-auto px-5 py-2">
            {COMPANY_ANNOUNCEMENTS.map((item) => (
              <article key={item.id} className="py-3.5">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-amber-800">{item.categoryLabelVi}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.dateVi}</span>
                </div>
                <h3 className="mt-1 text-sm font-bold text-slate-900">{item.titleVi}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.summaryVi}</p>
              </article>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
            <span>Nhấn Esc để đóng và quay lại văn phòng</span>
            <button
              type="button"
              onClick={closeActiveModal}
              className="rounded-lg bg-[#223042] px-3.5 py-1.5 font-semibold text-white transition-colors hover:bg-[#192433]"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeModal === 'meetingNotes') {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="meeting-notes-modal-title"
        data-testid="modal-meeting-notes"
        className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/45 p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) closeActiveModal();
        }}
      >
        <div className="w-full max-w-[560px] rounded-2xl border border-slate-300 bg-[#fbfaf7] shadow-2xl">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-100 text-sky-800">
                <ClipboardList className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2
                  id="meeting-notes-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  {MEETING_NOTES_A03.titleVi}
                </h2>
                <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                  <Calendar className="h-3.5 w-3.5 shrink-0" />
                  <span>{MEETING_NOTES_A03.scheduleVi}</span>
                  <span aria-hidden="true">·</span>
                  <span>Chủ trì: {MEETING_NOTES_A03.hostVi}</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              data-testid="modal-close-button"
              onClick={closeActiveModal}
              aria-label="Đóng ghi chú phòng họp"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="max-h-[65vh] space-y-4 overflow-y-auto px-5 py-4 text-xs">
            <section>
              <h3 className="text-xs font-bold text-slate-800">Chương trình họp</h3>
              <ol className="mt-1.5 list-decimal space-y-1 pl-4 leading-relaxed text-slate-700">
                {MEETING_NOTES_A03.agendaVi.map((point, idx) => (
                  <li key={idx}>{point}</li>
                ))}
              </ol>
            </section>

            <section className="border-t border-slate-200/80 pt-3">
              <h3 className="text-xs font-bold text-slate-800">Nội dung thảo luận</h3>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 leading-relaxed text-slate-700">
                {MEETING_NOTES_A03.discussionPointsVi.map((point, idx) => (
                  <li key={idx}>{point}</li>
                ))}
              </ul>
            </section>

            <section className="border-t border-slate-200/80 pt-3">
              <h3 className="text-xs font-bold text-slate-800">Hành động tiếp theo</h3>
              <div className="mt-2 space-y-2">
                {MEETING_NOTES_A03.actionItems.map((act) => (
                  <div
                    key={act.id}
                    className="flex items-start gap-2 rounded-lg border border-slate-200/90 bg-white px-3 py-2"
                  >
                    {act.done ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-900">{act.taskVi}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        Phụ trách: {act.ownerVi} · Hạn: {act.dueVi}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
            <span>Nhấn Esc để đóng ghi chú</span>
            <button
              type="button"
              onClick={closeActiveModal}
              className="rounded-lg bg-[#223042] px-3.5 py-1.5 font-semibold text-white transition-colors hover:bg-[#192433]"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
