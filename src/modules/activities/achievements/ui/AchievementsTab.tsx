import type { AchievementId } from '../../../../kernel/types/activity';
import type { EquippedPetLoadout } from '../../../../kernel/types/inventory';
import { FOCUS_RING } from '../../../../ui/hud/hudTheme';
import { OfficeProgress } from '../../../../ui/shared/OfficeProgress';
import { ACHIEVEMENT_DEFINITIONS, getAchievementProgress } from '../domain/achievements';
import { useAchievementsStore } from '../store/useAchievementsStore';

export function AchievementsTab({
  equippedPet,
  onBadgeEquipped,
}: {
  equippedPet: EquippedPetLoadout | null;
  onBadgeEquipped: (badgeId: AchievementId | null) => void;
}) {
  const { activeBadgeId, claimedAchievements, claimAchievement, equipBadge, stats, unlockedAchievements } =
    useAchievementsStore();
  const handleEquipBadge = async (achievementId: AchievementId | null) => {
    const result = await equipBadge(achievementId);
    if (result.ok) onBadgeEquipped(result.profile.activeBadgeId);
  };

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="achievements-panel">
      {ACHIEVEMENT_DEFINITIONS.map((ach) => {
        const currentVal = getAchievementProgress({ stats, equippedPet }, ach.id);
        const unlocked = unlockedAchievements.includes(ach.id);
        const claimed = claimedAchievements.includes(ach.id);
        const isEquipped = activeBadgeId === ach.id;

        return (
          <article
            key={ach.id}
            data-testid={`achievement-${ach.id}`}
            className="flex flex-col justify-between border-b border-office-border px-1 py-3"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span
                  className="rounded-md px-2 py-0.5 text-[10px] font-bold text-white"
                  style={{ backgroundColor: ach.badgeColor }}
                >
                  {ach.badgeLabelVi}
                </span>
                <span className="text-[11px] font-bold text-amber-800">+{ach.rewardOc} OC</span>
              </div>
              <h3 className="mt-2 text-sm font-bold text-slate-900">{ach.titleVi}</h3>
              <p className="mt-0.5 text-xs text-slate-600">{ach.descriptionVi}</p>
              <div className="mt-2 flex items-center gap-2 text-xs font-semibold text-slate-700">
                <OfficeProgress
                  label={`Tiến độ ${ach.titleVi}`}
                  value={currentVal}
                  max={ach.target}
                  className="flex-1"
                />
                <span>
                  {Math.min(currentVal, ach.target)}/{ach.target}
                </span>
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
              {claimed && <span className="mr-auto text-xs font-semibold text-emerald-800">Đã nhận thưởng</span>}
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
                  aria-pressed={isEquipped}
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
              {!unlocked && <span className="py-1 text-[11px] font-medium text-slate-600">Chưa mở khóa</span>}
            </div>
          </article>
        );
      })}
    </div>
  );
}
