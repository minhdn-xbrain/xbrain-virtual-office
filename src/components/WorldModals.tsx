import { Suspense, lazy } from 'react';
import {
  Calendar,
  CheckCircle2,
  Circle,
  ClipboardList,
  Megaphone,
  X,
} from 'lucide-react';
import { COMPANY_ANNOUNCEMENTS, MEETING_NOTES_A03 } from '../config/officeContent';
import { useGameStore } from '../store/useGameStore';
import { useEconomyStore } from '../store/useEconomyStore';
import { FOCUS_RING } from './hud/hudTheme';

const LazyShopInventoryModal = lazy(() => import('./shop/ShopInventoryModal'));
const LazyGameCenterModal = lazy(() => import('./gamecenter/GameCenterModal'));
const LazyDeskEditorModal = lazy(() => import('./desk/DeskEditorModal'));
const LazyLivingOfficeModal = lazy(() => import('./living/LivingOfficeModal'));
const LazyAdminConsoleModal = lazy(() => import('./admin/AdminConsoleModal'));

function ModalLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-300 bg-[#fbfaf7] p-5 shadow-2xl">
        <div className="flex items-center gap-3">
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-800"
            aria-hidden="true"
          />
          <span className="text-xs font-bold text-slate-800">Đang tải giao diện...</span>
        </div>
        <div className="mt-4 space-y-2.5" aria-hidden="true">
          <div className="h-3 w-3/4 rounded bg-slate-200" />
          <div className="h-3 w-1/2 rounded bg-slate-200" />
          <div className="grid grid-cols-3 gap-2 pt-2">
            <div className="h-14 rounded-xl bg-slate-200/80" />
            <div className="h-14 rounded-xl bg-slate-200/80" />
            <div className="h-14 rounded-xl bg-slate-200/80" />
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
  const announcementMessage = useEconomyStore((s) => s.world.announcementMessage);

  if (!activeModal) return null;

  if (activeModal === 'shop') {
    return (
      <Suspense fallback={<ModalLoadingFallback />}>
        <LazyShopInventoryModal />
      </Suspense>
    );
  }

  if (activeModal === 'gameCenter' || activeModal === 'gomoku') {
    return (
      <Suspense fallback={<ModalLoadingFallback />}>
        <LazyGameCenterModal />
      </Suspense>
    );
  }

  if (activeModal === 'deskEditor') {
    return (
      <Suspense fallback={<ModalLoadingFallback />}>
        <LazyDeskEditorModal />
      </Suspense>
    );
  }

  if (activeModal === 'livingOffice') {
    return (
      <Suspense fallback={<ModalLoadingFallback />}>
        <LazyLivingOfficeModal />
      </Suspense>
    );
  }

  if (activeModal === 'adminConsole') {
    return (
      <Suspense fallback={<ModalLoadingFallback />}>
        <LazyAdminConsoleModal />
      </Suspense>
    );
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
        <div className="flex max-h-[85vh] w-full max-w-[540px] flex-col overflow-hidden rounded-2xl border border-slate-300 bg-[#fbfaf7] shadow-2xl">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                <Megaphone className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="announcements-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  Bảng thông báo công ty
                </h2>
                <p className="text-xs text-slate-600">Khu vực A01 – Lễ tân · Bản tin nội bộ</p>
              </div>
            </div>
            <button
              type="button"
              data-testid="modal-close-button"
              onClick={closeActiveModal}
              aria-label="Đóng bảng thông báo"
              className={`flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 ${FOCUS_RING}`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 divide-y divide-slate-200/80 overflow-y-auto px-5 py-2">
            <article className="my-3 rounded-xl border border-[#D8BB8E] bg-[#fff8ee] p-3.5" data-testid="shared-office-announcement">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#a94f25]">Thông báo mới nhất từ văn phòng</div>
              <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{announcementMessage}</p>
            </article>
            {COMPANY_ANNOUNCEMENTS.map((item) => (
              <article key={item.id} className="py-3.5">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <span className="font-semibold text-amber-800">{item.categoryLabelVi}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.dateVi}</span>
                </div>
                <h3 className="mt-1 text-sm font-bold text-slate-900">{item.titleVi}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-700">{item.summaryVi}</p>
              </article>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-600">
            <span>Nhấn Esc để đóng và quay lại văn phòng</span>
            <button
              type="button"
              onClick={closeActiveModal}
              className={`min-h-[34px] rounded-lg bg-[#223042] px-3.5 py-1.5 font-semibold text-white transition-colors hover:bg-[#192433] ${FOCUS_RING}`}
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
        <div className="flex max-h-[85vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border border-slate-300 bg-[#fbfaf7] shadow-2xl">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-100 text-sky-800">
                <ClipboardList className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="meeting-notes-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  {MEETING_NOTES_A03.titleVi}
                </h2>
                <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-600">
                  <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
              className={`flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 ${FOCUS_RING}`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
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
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-900">{act.taskVi}</div>
                      <div className="mt-0.5 text-[11px] text-slate-600">
                        Phụ trách: {act.ownerVi} · Hạn: {act.dueVi}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-600">
            <span>Nhấn Esc để đóng ghi chú</span>
            <button
              type="button"
              onClick={closeActiveModal}
              className={`min-h-[34px] rounded-lg bg-[#223042] px-3.5 py-1.5 font-semibold text-white transition-colors hover:bg-[#192433] ${FOCUS_RING}`}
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
