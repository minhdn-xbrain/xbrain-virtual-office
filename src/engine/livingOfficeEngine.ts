import { getCatalogItemById } from '../config/itemCatalog';
import { getIsoWeekKey, getLocalDateKey } from './economyEngine';
import type {
  AchievementDefinition,
  AchievementId,
  CommunityGoalState,
  DailyQuestDefinition,
  DailyQuestId,
  DailyQuestProgress,
  HiddenObjectSpawn,
  PlayerProfileState,
  SeasonalEventDefinition,
  SeasonalEventId,
  VoxelBaseModelId,
  VoxelModelPalette,
} from '../types/v2';

export const HIDDEN_OBJECT_REWARD_OC = 25;
export const COMMUNITY_GOAL_TARGET = 50;
export const COMMUNITY_GOAL_BONUS_OC = 100;
export const COMMUNITY_GOAL_DEMO_SEED = 22;

export const DAILY_QUEST_DEFINITIONS: readonly DailyQuestDefinition[] = [
  {
    id: 'quest_morning_start',
    titleVi: 'Khởi đầu ngày mới',
    descriptionVi: 'Pha cà phê tại A04 hoặc ngồi vào bất kỳ ghế làm việc nào.',
    target: 1,
    rewardOc: 40,
  },
  {
    id: 'quest_arcade_play',
    titleVi: 'Giải trí giờ nghỉ',
    descriptionVi: 'Chơi 1 ván mini-game bất kỳ tại Trung tâm Game A06.',
    target: 1,
    rewardOc: 50,
  },
  {
    id: 'quest_desk_decor',
    titleVi: 'Góc bàn gọn gàng',
    descriptionVi: 'Nhận bàn riêng A02 và đặt hoặc cập nhật trang trí trên bàn.',
    target: 1,
    rewardOc: 45,
  },
  {
    id: 'quest_friendly_colleague',
    titleVi: 'Đồng nghiệp thân thiện',
    descriptionVi: 'Vẫy tay chào (phím 1), gửi tin nhắn trò chuyện hoặc tặng quà đồng nghiệp.',
    target: 1,
    rewardOc: 35,
  },
  {
    id: 'quest_office_detective',
    titleVi: 'Thám tử văn phòng',
    descriptionVi: 'Thu thập ít nhất 2 vật phẩm ẩn rải khắp văn phòng (nhấn E).',
    target: 2,
    rewardOc: 60,
  },
] as const;

export const ACHIEVEMENT_DEFINITIONS: readonly AchievementDefinition[] = [
  {
    id: 'ach_newcomer',
    titleVi: 'Người mới năng động',
    descriptionVi: 'Bắt đầu hành trình tại Văn phòng Ảo V2.',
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

export const SEASONAL_EVENTS: readonly SeasonalEventDefinition[] = [
  {
    id: 'normal',
    nameVi: 'Ngày thường',
    descriptionVi: 'Không khí làm việc ấm cúng, gọn gàng thường ngày tại văn phòng.',
    accentColor: '#3b82f6',
    bannerTextVi: 'Văn phòng làm việc hiện đại · Chúc một ngày hiệu quả!',
  },
  {
    id: 'tet',
    nameVi: 'Tết Nguyên Đán',
    descriptionVi: 'Đèn lồng đỏ, hoa mai vàng và không khí xuân rộn ràng khắp A01–A06.',
    accentColor: '#dc2626',
    bannerTextVi: 'Chúc Mừng Năm Mới · An Khang Thịnh Vượng!',
  },
  {
    id: 'christmas',
    nameVi: 'Giáng Sinh',
    descriptionVi: 'Cây thông Noel lung linh, vòng nguyệt quế và quà tặng mùa lễ hội.',
    accentColor: '#15803d',
    bannerTextVi: 'Giáng Sinh An Lành · Ấm áp cùng đồng nghiệp!',
  },
  {
    id: 'birthday',
    nameVi: 'Sinh nhật Công ty',
    descriptionVi: 'Cờ dây rực rỡ, hộp quà và tiệc mừng sinh nhật toàn công ty.',
    accentColor: '#7c3aed',
    bannerTextVi: 'Chúc Mừng Sinh Nhật Công Ty · Bứt phá vươn xa!',
  },
] as const;

export interface SeasonalWorldPropPlacement {
  id: string;
  baseModel: VoxelBaseModelId;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  palette: VoxelModelPalette;
}

/**
 * Verified non-blocking 3D placements for seasonal props in open corners/margins
 * across A01, Central Spine, A04, and A06.
 */
export function getSeasonalWorldProps(eventId: SeasonalEventId): SeasonalWorldPropPlacement[] {
  if (eventId === 'normal') return [];

  if (eventId === 'tet') {
    return [
      {
        id: 'season-tet-tree-a01',
        baseModel: 'seasonal_tree',
        x: 9.75,
        y: 0,
        z: 10.85,
        rotY: 0.2,
        scale: 1.55,
        palette: { primary: '#facc15', secondary: '#dc2626', accent: '#fde047' },
      },
      {
        id: 'season-tet-lantern-1',
        baseModel: 'seasonal_lantern',
        x: 10.85,
        y: 2.2,
        z: 10.5,
        rotY: 0,
        scale: 1.15,
        palette: { primary: '#dc2626', secondary: '#facc15', accent: '#fef08a' },
      },
      {
        id: 'season-tet-lantern-2',
        baseModel: 'seasonal_lantern',
        x: 13.15,
        y: 2.2,
        z: 10.5,
        rotY: 0,
        scale: 1.15,
        palette: { primary: '#dc2626', secondary: '#facc15', accent: '#fef08a' },
      },
      {
        id: 'season-tet-banner-a06',
        baseModel: 'seasonal_banner',
        x: 1.0,
        y: 2.35,
        z: 11.4,
        rotY: 0,
        scale: 1.3,
        palette: { primary: '#dc2626', secondary: '#facc15', accent: '#ef4444' },
      },
      {
        id: 'season-tet-tree-a04',
        baseModel: 'seasonal_tree',
        x: -7.0,
        y: 0,
        z: -4.15,
        rotY: -0.4,
        scale: 1.35,
        palette: { primary: '#fb7185', secondary: '#b91c1c', accent: '#fde047' },
      },
      {
        id: 'season-tet-gift-a01',
        baseModel: 'gift_box',
        x: 10.35,
        y: 0,
        z: 10.85,
        rotY: 0.35,
        scale: 1.25,
        palette: { primary: '#dc2626', secondary: '#facc15', accent: '#fef08a' },
      },
    ];
  }

  if (eventId === 'christmas') {
    return [
      {
        id: 'season-xmas-tree-a01',
        baseModel: 'seasonal_tree',
        x: 9.75,
        y: 0,
        z: 10.85,
        rotY: 0,
        scale: 1.75,
        palette: { primary: '#15803d', secondary: '#dc2626', accent: '#facc15' },
      },
      {
        id: 'season-xmas-gift-1',
        baseModel: 'gift_box',
        x: 10.4,
        y: 0,
        z: 10.85,
        rotY: 0.25,
        scale: 1.2,
        palette: { primary: '#dc2626', secondary: '#f8fafc', accent: '#16a34a' },
      },
      {
        id: 'season-xmas-gift-2',
        baseModel: 'gift_box',
        x: 9.15,
        y: 0,
        z: 10.85,
        rotY: -0.3,
        scale: 1.05,
        palette: { primary: '#1d4ed8', secondary: '#facc15', accent: '#fef08a' },
      },
      {
        id: 'season-xmas-tree-a06',
        baseModel: 'seasonal_tree',
        x: 5.15,
        y: 0,
        z: 10.8,
        rotY: 0.4,
        scale: 1.5,
        palette: { primary: '#166534', secondary: '#ef4444', accent: '#fde047' },
      },
      {
        id: 'season-xmas-banner-spine',
        baseModel: 'seasonal_banner',
        x: -5.0,
        y: 2.35,
        z: 5.0,
        rotY: 0,
        scale: 1.3,
        palette: { primary: '#15803d', secondary: '#dc2626', accent: '#facc15' },
      },
    ];
  }

  // birthday
  return [
    {
      id: 'season-bday-banner-a01',
      baseModel: 'seasonal_banner',
      x: 12.0,
      y: 2.35,
      z: 10.9,
      rotY: 0,
      scale: 1.4,
      palette: { primary: '#ec4899', secondary: '#3b82f6', accent: '#facc15' },
    },
    {
      id: 'season-bday-banner-a06',
      baseModel: 'seasonal_banner',
      x: 1.0,
      y: 2.35,
      z: 11.4,
      rotY: 0,
      scale: 1.35,
      palette: { primary: '#8b5cf6', secondary: '#f59e0b', accent: '#10b981' },
    },
    {
      id: 'season-bday-gift-1',
      baseModel: 'gift_box',
      x: 9.75,
      y: 0,
      z: 10.85,
      rotY: 0.2,
      scale: 1.35,
      palette: { primary: '#8b5cf6', secondary: '#facc15', accent: '#ec4899' },
    },
    {
      id: 'season-bday-gift-2',
      baseModel: 'gift_box',
      x: 10.4,
      y: 0,
      z: 10.85,
      rotY: -0.35,
      scale: 1.15,
      palette: { primary: '#06b6d4', secondary: '#f43f5e', accent: '#fef08a' },
    },
    {
      id: 'season-bday-lantern-a04',
      baseModel: 'seasonal_lantern',
      x: -7.25,
      y: 2.2,
      z: -2.0,
      rotY: 0,
      scale: 1.1,
      palette: { primary: '#a855f7', secondary: '#facc15', accent: '#fde047' },
    },
  ];
}

/**
 * Pool of verified walkable, non-blocking coordinates across A01–A06.
 * Every coordinate sits in clear open aisles away from walls, desks, chairs, and props.
 */
const HIDDEN_OBJECT_SPOT_POOL: readonly Omit<HiddenObjectSpawn, 'id' | 'rewardOc'>[] = [
  {
    nameVi: 'Tách Espresso Vàng',
    zoneId: 'A04',
    x: -9.5,
    z: -1.75,
    color: '#f59e0b',
    accentColor: '#fef3c7',
  },
  {
    nameVi: 'Huy hiệu Sáng tạo',
    zoneId: 'A01',
    x: 10.25,
    z: 9.25,
    color: '#ec4899',
    accentColor: '#fce7f3',
  },
  {
    nameVi: 'USB Bí mật Sprint 14',
    zoneId: 'A02',
    x: 5.75,
    z: -1.25,
    color: '#06b6d4',
    accentColor: '#cffafe',
  },
  {
    nameVi: 'Quân cờ Cẩm thạch',
    zoneId: 'A06',
    x: 1.5,
    z: 6.5,
    color: '#10b981',
    accentColor: '#d1fae5',
  },
  {
    nameVi: 'Sổ tay Chiến lược',
    zoneId: 'A03',
    x: -7.25,
    z: 6.25,
    color: '#8b5cf6',
    accentColor: '#ede9fe',
  },
  {
    nameVi: 'Bút ký Giám đốc',
    zoneId: 'A05',
    x: -7.5,
    z: -7.25,
    color: '#eab308',
    accentColor: '#fef9c3',
  },
  {
    nameVi: 'Móc khóa Voxel',
    zoneId: 'A02',
    x: 5.75,
    z: 3.5,
    color: '#f97316',
    accentColor: '#ffedd5',
  },
  {
    nameVi: 'Thẻ Trà sữa Miễn phí',
    zoneId: 'A04',
    x: -7.25,
    z: 0.75,
    color: '#d946ef',
    accentColor: '#fae8ff',
  },
];

function hashDateKey(dateKey: string): number {
  let h = 2166136261;
  for (let i = 0; i < dateKey.length; i += 1) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Deterministic 5 daily hidden objects keyed by YYYY-MM-DD so every player in the office
 * hunts the same 5 walkable spots each day.
 */
export function getDailyHiddenObjects(dateKey = getLocalDateKey()): HiddenObjectSpawn[] {
  const seed = hashDateKey(dateKey);
  const count = 5;
  const total = HIDDEN_OBJECT_SPOT_POOL.length;
  const chosen: HiddenObjectSpawn[] = [];
  const usedIndices = new Set<number>();

  let cursor = seed % total;
  while (chosen.length < count) {
    if (!usedIndices.has(cursor)) {
      usedIndices.add(cursor);
      const base = HIDDEN_OBJECT_SPOT_POOL[cursor];
      chosen.push({
        ...base,
        id: `hidden-${dateKey}-${chosen.length + 1}`,
        rewardOc: HIDDEN_OBJECT_REWARD_OC,
      });
    }
    cursor = (cursor + 3) % total;
  }

  return chosen;
}

export function createInitialDailyQuests(): Record<DailyQuestId, DailyQuestProgress> {
  return {
    quest_morning_start: { questId: 'quest_morning_start', progress: 0, claimed: false },
    quest_arcade_play: { questId: 'quest_arcade_play', progress: 0, claimed: false },
    quest_desk_decor: { questId: 'quest_desk_decor', progress: 0, claimed: false },
    quest_friendly_colleague: { questId: 'quest_friendly_colleague', progress: 0, claimed: false },
    quest_office_detective: { questId: 'quest_office_detective', progress: 0, claimed: false },
  };
}

export function normalizeDailyQuestsAndHidden(
  profile: PlayerProfileState,
  nowMs = Date.now(),
): PlayerProfileState {
  const todayKey = getLocalDateKey(nowMs);
  let next = profile;
  if (profile.questsDateKey !== todayKey) {
    next = {
      ...next,
      questsDateKey: todayKey,
      quests: createInitialDailyQuests(),
    };
  }
  if (next.collectedHiddenIdsDateKey !== todayKey) {
    next = {
      ...next,
      collectedHiddenIdsDateKey: todayKey,
      collectedHiddenIds: [],
    };
  }
  return next;
}

export function incrementDailyQuestProgress(
  quests: Record<DailyQuestId, DailyQuestProgress>,
  questId: DailyQuestId,
  delta = 1,
): Record<DailyQuestId, DailyQuestProgress> {
  const def = DAILY_QUEST_DEFINITIONS.find((q) => q.id === questId);
  const current = quests[questId];
  if (!def || !current) return quests;
  const nextVal = Math.min(def.target, current.progress + Math.max(0, delta));
  if (nextVal === current.progress) return quests;
  return {
    ...quests,
    [questId]: {
      ...current,
      progress: nextVal,
    },
  };
}

export function getAchievementProgress(
  profile: PlayerProfileState,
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

export function getSeasonalEventDefinition(id: SeasonalEventId): SeasonalEventDefinition {
  return SEASONAL_EVENTS.find((e) => e.id === id) ?? SEASONAL_EVENTS[0];
}

export function createInitialCommunityGoal(
  supportsDemoNPCs: boolean,
  nowMs = Date.now(),
): CommunityGoalState {
  return {
    weekKey: getIsoWeekKey(nowMs),
    titleVi: 'Hoạt động gắn kết văn phòng tuần này',
    currentCount: supportsDemoNPCs ? COMMUNITY_GOAL_DEMO_SEED : 0,
    targetCount: COMMUNITY_GOAL_TARGET,
    bonusOc: COMMUNITY_GOAL_BONUS_OC,
    claimedByPlayer: false,
  };
}

export function getNpcGiftThankYouLine(npcName: string, itemId: string): string {
  const item = getCatalogItemById(itemId);
  const itemLabel = item ? item.nameVi : 'món quà dễ thương';
  const templates = [
    `Cảm ơn bạn nhiều lắm vì ${itemLabel}! Vui quá đi!`,
    `Ôi ${itemLabel}! Bạn thật chu đáo, cảm ơn nhiều nhé!`,
    `${npcName} nhận được ${itemLabel} rồi, cảm ơn đồng nghiệp tuyệt vời!`,
  ];
  let sum = 0;
  for (let i = 0; i < itemId.length; i += 1) sum += itemId.charCodeAt(i);
  return templates[sum % templates.length];
}
