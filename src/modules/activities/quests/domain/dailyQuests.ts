import { getLocalDateKey } from '../../../../kernel/types/dateKeys';
import type { DailyQuestId, DailyQuestProgress, HiddenObjectSpawn } from '../../../../kernel/types/activity';
import type { PlayerProfileState } from '../../../../kernel/ports/officeSave';
import type { DailyQuestDefinition } from './types';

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
  timeZone?: string,
): PlayerProfileState {
  const todayKey = getLocalDateKey(nowMs, timeZone);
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
