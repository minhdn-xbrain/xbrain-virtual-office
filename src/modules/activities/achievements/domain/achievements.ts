import { BRAND } from '../../../../kernel/config/brand';
import type { AchievementId } from '../../../../kernel/types/activity';
import type { PlayerProfileState } from '../../../../kernel/ports/officeSave';
import type { AchievementDefinition } from './types';

export const ACHIEVEMENT_DEFINITIONS: readonly AchievementDefinition[] = [
  {
    id: 'ach_newcomer',
    titleVi: 'Người mới năng động',
    descriptionVi: `Bắt đầu hành trình tại ${BRAND.name}.`,
    badgeLabelVi: 'Tân binh',
    badgeColor: '#0284c7',
    target: 1,
    rewardOc: 30,
  },
  {
    id: 'ach_shopper',
    titleVi: 'Tín đồ mua sắm',
    descriptionVi: 'Mua ít nhất 3 vật phẩm tại Cửa hàng văn phòng.',
    badgeLabelVi: 'Sành điệu',
    badgeColor: '#d97706',
    target: 3,
    rewardOc: 60,
  },
  {
    id: 'ach_desk_master',
    titleVi: 'Chủ nhân góc làm việc',
    descriptionVi: 'Trang trí ít nhất 3 ô trên bàn làm việc của riêng bạn.',
    badgeLabelVi: 'Decor Pro',
    badgeColor: '#059669',
    target: 3,
    rewardOc: 70,
  },
  {
    id: 'ach_pet_friend',
    titleVi: 'Bạn thân thú cưng',
    descriptionVi: 'Sở hữu và trang bị 1 người bạn thú cưng văn phòng.',
    badgeLabelVi: 'Yêu Pet',
    badgeColor: '#ea580c',
    target: 1,
    rewardOc: 55,
  },
  {
    id: 'ach_arcade_pro',
    titleVi: 'Cao thủ A06 Arcade',
    descriptionVi: 'Hoàn thành ít nhất 3 lượt chơi tại Trung tâm Game A06.',
    badgeLabelVi: 'Game Thủ',
    badgeColor: '#7c3aed',
    target: 3,
    rewardOc: 80,
  },
  {
    id: 'ach_detective',
    titleVi: 'Mắt tinh văn phòng',
    descriptionVi: 'Thu thập tổng cộng 3 vật phẩm ẩn trong văn phòng.',
    badgeLabelVi: 'Thám tử',
    badgeColor: '#0f766e',
    target: 3,
    rewardOc: 65,
  },
  {
    id: 'ach_generous',
    titleVi: 'Đồng nghiệp hào phóng',
    descriptionVi: 'Tặng ít nhất 1 món quà cho đồng nghiệp trong văn phòng.',
    badgeLabelVi: 'Tốt bụng',
    badgeColor: '#db2777',
    target: 1,
    rewardOc: 50,
  },
  {
    id: 'ach_overtime_hero',
    titleVi: 'Chiến binh Tăng ca',
    descriptionVi: 'Trải nghiệm chế độ ánh sáng Tăng ca đêm hoặc bật đèn bàn.',
    badgeLabelVi: 'Tăng ca',
    badgeColor: '#334155',
    target: 1,
    rewardOc: 45,
  },
] as const;

export function getAchievementProgress(
  profile: Pick<PlayerProfileState, 'stats' | 'equippedPet'>,
  achievementId: AchievementId,
): number {
  switch (achievementId) {
    case 'ach_newcomer':
      return 1;
    case 'ach_shopper':
      return profile.stats.itemsPurchased;
    case 'ach_desk_master':
      return profile.stats.decorPlacedCount;
    case 'ach_pet_friend':
      return profile.equippedPet ? 1 : 0;
    case 'ach_arcade_pro':
      return profile.stats.gamesPlayed;
    case 'ach_detective':
      return profile.stats.hiddenObjectsFound;
    case 'ach_generous':
      return profile.stats.giftsSent;
    case 'ach_overtime_hero':
      return profile.stats.overtimeMinutes;
  }
}

export function evaluateUnlockedAchievements(profile: PlayerProfileState): AchievementId[] {
  const set = new Set<AchievementId>(profile.unlockedAchievements);
  for (const def of ACHIEVEMENT_DEFINITIONS) {
    if (getAchievementProgress(profile, def.id) >= def.target) {
      set.add(def.id);
    }
  }
  return Array.from(set);
}

export function getAchievementDefinition(id: AchievementId | null | undefined): AchievementDefinition | null {
  if (!id) return null;
  return ACHIEVEMENT_DEFINITIONS.find((a) => a.id === id) ?? null;
}
