import React, { useMemo } from 'react';
import { Award, CalendarHeart, CheckCircle2, Sparkles, Target, X } from 'lucide-react';
import { getLocalDateKey } from '../../engine/economyEngine';
import {
  ACHIEVEMENT_DEFINITIONS,
  DAILY_QUEST_DEFINITIONS,
  SEASONAL_EVENTS,
  getAchievementProgress,
  getDailyHiddenObjects,
} from '../../engine/livingOfficeEngine';
import { useEconomyStore } from '../../store/useEconomyStore';
import { networkAdapter, useGameStore } from '../../store/useGameStore';
import { FOCUS_RING } from '../hud/hudTheme';

export const LivingOfficeModal: React.FC = () => {
  const closeActiveModal = useGameStore((s) => s.closeActiveModal);
  const teleportToZone = useGameStore((s) => s.teleportToZone);

  const profile = useEconomyStore((s) => s.profile);
  const activeSeasonalEvent = useEconomyStore((s) => s.world.activeSeasonalEvent);
  const communityGoal = useEconomyStore((s) => s.world.communityGoal);
  const activeLivingTab = useEconomyStore((s) => s.activeLivingTab);
  const setActiveLivingTab = useEconomyStore((s) => s.setActiveLivingTab);
  const claimQuest = useEconomyStore((s) => s.claimQuest);
  const claimAchievement = useEconomyStore((s) => s.claimAchievement);
  const equipBadge = useEconomyStore((s) => s.equipBadge);
  const setSeasonalEvent = useEconomyStore((s) => s.setSeasonalEvent);
  const claimCommunityGoal = useEconomyStore((s) => s.claimCommunityGoal);

  const todayHidden = useMemo(() => getDailyHiddenObjects(getLocalDateKey()), []);
  const collectedSet = useMemo(() => {
    const todayKey = getLocalDateKey();
    return profile.collectedHiddenIdsDateKey === todayKey
      ? new Set(profile.collectedHiddenIds)
      : new Set<string>();
  }, [profile.collectedHiddenIds, profile.collectedHiddenIdsDateKey]);

  const communityPct = Math.min(
    100,
    Math.round((communityGoal.currentCount / Math.max(1, communityGoal.targetCount)) * 100),
  );

  const handleEquipBadge = async (achievementId: typeof profile.activeBadgeId) => {
    const res = await equipBadge(achievementId);
    if (res.ok) {
      networkAdapter.updateLocalV2Meta?.({ activeBadgeId: res.profile.activeBadgeId });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="living-office-modal-title"
      data-testid="living-office-modal"
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeActiveModal();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-[#fbfaf7] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5">
          <div>
            <h2 id="living-office-modal-title" className="text-base font-bold text-slate-900">
              Nhiệm vụ &amp; Sự kiện Văn phòng
            </h2>
            <p className="text-xs text-slate-600">
              Hoàn thành nhiệm vụ ngày, săn vật phẩm ẩn, mở huy hiệu và hòa mình vào sự kiện theo mùa
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex min-h-[36px] items-center rounded-lg border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">
              {profile.walletBalance.toLocaleString('vi-VN')} OC
            </div>
            <button
              type="button"
              data-testid="close-living-modal-btn"
              aria-label="Đóng Nhiệm vụ và Sự kiện"
              onClick={closeActiveModal}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 ${FOCUS_RING}`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-white px-5 py-2.5">
          {(
            [
              { id: 'quests', label: 'Nhiệm vụ ngày', icon: Sparkles },
              { id: 'achievements', label: 'Thành tích & Huy hiệu', icon: Award },
              { id: 'events', label: 'Sự kiện theo mùa', icon: CalendarHeart },
              { id: 'community', label: 'Mục tiêu cộng đồng', icon: Target },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`living-tab-${tab.id}`}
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeLivingTab === 'quests' && (
            <div className="space-y-5" data-testid="daily-quests-panel">
              {/* 5 Daily Quests */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                  5 Nhiệm vụ ngày hôm nay ({profile.questsDateKey})
                </h3>
                {DAILY_QUEST_DEFINITIONS.map((q) => {
                  const prog = profile.quests[q.id] ?? {
                    questId: q.id,
                    progress: 0,
                    claimed: false,
                  };
                  const pct = Math.min(100, Math.round((prog.progress / q.target) * 100));
                  const ready = !prog.claimed && prog.progress >= q.target;

                  return (
                    <div
                      key={q.id}
                      data-testid={`quest-row-${q.id}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">{q.titleVi}</span>
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold text-amber-900">
                            +{q.rewardOc} OC
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600">{q.descriptionVi}</p>
                        <div className="mt-2 flex items-center gap-2">
                          <div className="h-2 w-40 overflow-hidden rounded-full bg-slate-200">
                            <div
                              className={`h-full rounded-full transition-all ${
                                prog.claimed ? 'bg-emerald-600' : 'bg-blue-600'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-semibold text-slate-700">
                            {prog.progress}/{q.target}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!ready}
                        data-testid={`claim-quest-${q.id}`}
                        title={
                          prog.claimed
                            ? 'Bạn đã nhận thưởng nhiệm vụ này hôm nay'
                            : ready
                              ? `Nhận thưởng +${q.rewardOc} OC`
                              : `Hoàn thành tiến độ (${prog.progress}/${q.target}) để nhận thưởng`
                        }
                        onClick={() => void claimQuest(q.id)}
                        className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                          prog.claimed
                            ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                            : ready
                              ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                              : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-600'
                        }`}
                      >
                        {prog.claimed ? 'Đã nhận' : ready ? 'Nhận thưởng' : 'Chưa xong'}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* 5 Daily Hidden Objects Radar */}
              <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wide text-teal-900">
                      Vật phẩm ẩn trong ngày ({collectedSet.size}/{todayHidden.length})
                    </h3>
                    <p className="text-[11px] text-teal-800">
                      Đi đến khu vực gợi ý và nhấn phím E để thu thập (+25 OC mỗi vật phẩm)
                    </p>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {todayHidden.map((obj) => {
                    const found = collectedSet.has(obj.id);
                    return (
                      <div
                        key={obj.id}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                          found
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                            : 'border-teal-200 bg-white text-slate-800'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate font-bold">{obj.nameVi}</div>
                          <div className="text-[11px] text-slate-600">Khu vực {obj.zoneId}</div>
                        </div>
                        {found ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-label="Đã thu thập" />
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              teleportToZone(obj.zoneId);
                              closeActiveModal();
                            }}
                            className={`min-h-[30px] rounded bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-teal-800 ${FOCUS_RING}`}
                          >
                            Tới {obj.zoneId}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeLivingTab === 'achievements' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="achievements-panel">
              {ACHIEVEMENT_DEFINITIONS.map((ach) => {
                const currentVal = getAchievementProgress(profile, ach.id);
                const unlocked = profile.unlockedAchievements.includes(ach.id);
                const claimed = profile.claimedAchievements.includes(ach.id);
                const isEquipped = profile.activeBadgeId === ach.id;

                return (
                  <div
                    key={ach.id}
                    data-testid={`achievement-${ach.id}`}
                    className={`flex flex-col justify-between rounded-xl border p-3.5 ${
                      unlocked ? 'border-slate-200 bg-white' : 'border-slate-200 bg-slate-50/80'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="rounded-md px-2 py-0.5 text-[10px] font-bold text-white"
                          style={{ backgroundColor: ach.badgeColor }}
                        >
                          {ach.badgeLabelVi}
                        </span>
                        <span className="text-[11px] font-bold text-amber-800">
                          +{ach.rewardOc} OC
                        </span>
                      </div>
                      <h3 className="mt-2 text-sm font-bold text-slate-900">{ach.titleVi}</h3>
                      <p className="mt-0.5 text-xs text-slate-600">{ach.descriptionVi}</p>
                      <div className="mt-2 text-[11px] font-semibold text-slate-700">
                        Tiến độ: {Math.min(currentVal, ach.target)}/{ach.target}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5">
                      {unlocked && !claimed && (
                        <button
                          type="button"
                          data-testid={`claim-ach-${ach.id}`}
                          onClick={() => void claimAchievement(ach.id)}
                          className={`min-h-[34px] rounded-lg bg-emerald-700 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 ${FOCUS_RING}`}
                        >
                          Nhận +{ach.rewardOc} OC
                        </button>
                      )}
                      {unlocked && (
                        <button
                          type="button"
                          data-testid={`equip-badge-${ach.id}`}
                          onClick={() => void handleEquipBadge(isEquipped ? null : ach.id)}
                          className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                            isEquipped
                              ? 'bg-[#223042] text-white'
                              : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                          }`}
                        >
                          {isEquipped ? 'Đang gắn huy hiệu' : 'Gắn huy hiệu'}
                        </button>
                      )}
                      {!unlocked && (
                        <span className="py-1 text-[11px] font-medium text-slate-600">Chưa mở khóa</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activeLivingTab === 'events' && (
            <div className="space-y-3" data-testid="seasonal-events-panel">
              <p className="text-xs text-slate-700">
                Chọn chủ đề sự kiện để thay đổi trang trí 3D theo mùa trong văn phòng và làm nổi bật vật phẩm lễ hội tại Cửa hàng.
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {SEASONAL_EVENTS.map((ev) => {
                  const active = activeSeasonalEvent === ev.id;
                  return (
                    <div
                      key={ev.id}
                      data-testid={`seasonal-event-card-${ev.id}`}
                      className={`flex flex-col justify-between rounded-xl border-2 p-4 transition-all ${
                        active ? 'bg-white shadow-sm' : 'border-slate-200 bg-white/90'
                      }`}
                      style={active ? { borderColor: ev.accentColor } : undefined}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-bold text-slate-900">{ev.nameVi}</h3>
                          <span
                            className="h-3 w-3 rounded-full"
                            style={{ backgroundColor: ev.accentColor }}
                          />
                        </div>
                        <p className="mt-1 text-xs text-slate-600">{ev.descriptionVi}</p>
                        <div className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700">
                          {ev.bannerTextVi}
                        </div>
                      </div>
                      <div className="mt-3 flex justify-end">
                        <button
                          type="button"
                          data-testid={`activate-event-${ev.id}`}
                          onClick={() => void setSeasonalEvent(ev.id)}
                          className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition-opacity ${FOCUS_RING} ${
                            active ? 'opacity-90' : 'hover:opacity-95'
                          }`}
                          style={{ backgroundColor: ev.accentColor }}
                        >
                          {active ? 'Đang kích hoạt' : 'Kích hoạt sự kiện'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeLivingTab === 'community' && (
            <div className="space-y-4" data-testid="community-goal-panel">
              <div className="rounded-2xl border border-indigo-200 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wide text-indigo-700">
                      Mục tiêu tuần {communityGoal.weekKey}
                    </div>
                    <h3 className="mt-0.5 text-base font-bold text-slate-900">
                      {communityGoal.titleVi}
                    </h3>
                  </div>
                  <div className="rounded-lg bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">
                    Thưởng chung: +{communityGoal.bonusOc} OC
                  </div>
                </div>

                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-800">
                    <span>
                      Tiến độ toàn văn phòng: {communityGoal.currentCount} /{' '}
                      {communityGoal.targetCount} hoạt động
                    </span>
                    <span>{communityPct}%</span>
                  </div>
                  <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-all"
                      style={{ width: `${communityPct}%` }}
                    />
                  </div>
                </div>

                <p className="mt-3 text-xs text-slate-600">
                  Mọi hoạt động chơi mini-game A06, trang trí bàn làm việc, tìm vật phẩm ẩn, hoàn thành nhiệm vụ và tặng quà cho đồng nghiệp đều đóng góp vào mục tiêu chung của văn phòng!
                </p>

                <div className="mt-4 flex justify-end">
                  <button
                    type="button"
                    disabled={
                      communityGoal.claimedByPlayer ||
                      communityGoal.currentCount < communityGoal.targetCount
                    }
                    data-testid="claim-community-goal-btn"
                    title={
                      communityGoal.claimedByPlayer
                        ? 'Bạn đã nhận thưởng mục tiêu cộng đồng tuần này'
                        : communityGoal.currentCount < communityGoal.targetCount
                          ? `Cần thêm ${communityGoal.targetCount - communityGoal.currentCount} hoạt động để mở thưởng`
                          : `Nhận thưởng +${communityGoal.bonusOc} OC`
                    }
                    onClick={() => void claimCommunityGoal()}
                    className={`min-h-[36px] rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                      communityGoal.claimedByPlayer
                        ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                        : communityGoal.currentCount >= communityGoal.targetCount
                          ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                          : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-600'
                    }`}
                  >
                    {communityGoal.claimedByPlayer
                      ? 'Đã nhận thưởng tuần này'
                      : communityGoal.currentCount >= communityGoal.targetCount
                        ? `Nhận thưởng +${communityGoal.bonusOc} OC`
                        : 'Đang tích lũy tiến độ...'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Consistent Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-white px-5 py-2.5 text-xs text-slate-600">
          <span>Nhấn Esc để đóng Nhiệm vụ &amp; Sự kiện</span>
          <button
            type="button"
            onClick={closeActiveModal}
            className={`min-h-[34px] rounded-lg bg-[#223042] px-3.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#192433] ${FOCUS_RING}`}
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};

export default LivingOfficeModal;
