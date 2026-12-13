import { moveListFocus } from '../shared/moveListFocus';
import { useOfficeOverlayStore } from '../overlay/useOfficeOverlayStore';
import { overlayManager } from '../overlay/OverlayManager';
import { useModalTabFocus } from '../overlay/useModalTabFocus';
import { AchievementsTab } from '../../modules/activities/achievements';
import {
  CommunityGoalTab,
  DailyQuestsTab,
  useQuestsStore,
  getDailyHiddenObjects,
} from '../../modules/activities/quests';

import { useWalletStore } from '../../modules/economy';
import { useInventoryStore } from '../../modules/inventory';
import { networkAdapter } from '../../world/store/worldBindings';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Award, Sparkles, Target, X } from 'lucide-react';
import { officeBusinessTime } from '../../app/officeBusinessClock';
import { getLocalDateKey } from '../../kernel/types/dateKeys';

import { useWorldStore } from '../../world/store/useWorldStore';
import { FOCUS_RING } from '../hud/hudTheme';

function readOfficeDateKey(): string {
  const { now, timeZone } = officeBusinessTime();
  return getLocalDateKey(now, timeZone);
}

export const LivingOfficeModal: React.FC = () => {
  const closeActiveModal = useOfficeOverlayStore((s) => s.closeActiveModal);
  const teleportToZone = useWorldStore((s) => s.teleportToZone);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalTabFocus('modal:livingOffice', dialogRef);

  const closeDialog = () => {
    if (!overlayManager.close('modal:livingOffice')) closeActiveModal();
  };

  const walletBalance = useWalletStore((s) => s.walletBalance);
  const collectedHiddenIds = useQuestsStore((s) => s.collectedHiddenIds);
  const collectedHiddenIdsDateKey = useQuestsStore((s) => s.collectedHiddenIdsDateKey);
  const equippedPet = useInventoryStore((s) => s.equippedPet);
  const activeLivingTab = useQuestsStore((s) => s.activeLivingTab);
  const setActiveLivingTab = useQuestsStore((s) => s.setActiveLivingTab);

  const [todayKey, setTodayKey] = useState(readOfficeDateKey);
  useEffect(() => {
    const timer = window.setInterval(() => setTodayKey(readOfficeDateKey()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const todayHidden = useMemo(() => getDailyHiddenObjects(todayKey), [todayKey]);
  const collectedSet = useMemo(
    () => new Set(collectedHiddenIdsDateKey === todayKey ? collectedHiddenIds : []),
    [todayKey, collectedHiddenIds, collectedHiddenIdsDateKey],
  );

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="living-office-modal-title"
      tabIndex={-1}
      data-overlay-id="modal:livingOffice"
      data-testid="living-office-modal"
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeDialog();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-[#fbfaf7] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5">
          <div>
            <h2 id="living-office-modal-title" className="text-base font-bold text-slate-900">
              Nhiệm vụ &amp; Sự kiện Văn phòng
            </h2>
            <p className="text-xs text-slate-600">Hoàn thành nhiệm vụ ngày, săn vật phẩm ẩn và mở huy hiệu cá nhân</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex min-h-[36px] items-center rounded-lg border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">
              {walletBalance.toLocaleString('vi-VN')} OC
            </div>
            <button
              type="button"
              autoFocus
              data-testid="close-living-modal-btn"
              aria-label="Đóng Nhiệm vụ và Sự kiện"
              onClick={closeDialog}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 ${FOCUS_RING}`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Categories */}
        <div
          role="tablist"
          aria-label="Danh mục Nhiệm vụ và Sự kiện"
          onKeyDown={(event) => moveListFocus(event, 'button[role="tab"]', 'horizontal')}
          className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-white px-5 py-2.5"
        >
          {(
            [
              { id: 'quests', label: 'Nhiệm vụ ngày', icon: Sparkles },
              { id: 'achievements', label: 'Thành tích & Huy hiệu', icon: Award },
              { id: 'community', label: 'Mục tiêu cộng đồng', icon: Target },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`living-tab-${tab.id}`}
                role="tab"
                id={`mission-tab-${tab.id}`}
                aria-selected={activeLivingTab === tab.id}
                aria-controls={`mission-panel-${tab.id}`}
                tabIndex={activeLivingTab === tab.id ? 0 : -1}
                onClick={() => setActiveLivingTab(tab.id)}
                className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                  activeLivingTab === tab.id
                    ? 'bg-[#223042] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {(['quests', 'achievements', 'community'] as const)
          .filter((id) => id !== activeLivingTab)
          .map((id) => (
            <div key={id} id={`mission-panel-${id}`} role="tabpanel" aria-labelledby={`mission-tab-${id}`} hidden />
          ))}
        <div
          role="tabpanel"
          id={`mission-panel-${activeLivingTab}`}
          aria-labelledby={`mission-tab-${activeLivingTab}`}
          className="flex-1 overflow-y-auto p-5"
        >
          {activeLivingTab === 'quests' && (
            <DailyQuestsTab
              todayHidden={todayHidden}
              collectedSet={collectedSet}
              visitZone={(zone) => {
                teleportToZone(zone);
                closeActiveModal();
              }}
            />
          )}

          {activeLivingTab === 'achievements' && (
            <AchievementsTab
              equippedPet={equippedPet}
              onBadgeEquipped={(activeBadgeId) => networkAdapter.updateLocalOfficeMetadata?.({ activeBadgeId })}
            />
          )}

          {activeLivingTab === 'community' && <CommunityGoalTab />}
        </div>
      </div>
    </div>
  );
};

export default LivingOfficeModal;
