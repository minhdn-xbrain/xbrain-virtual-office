import type { OfficeClientPort } from '../kernel/contracts/OfficeClientPort';
import type { CustomizationPort } from '../kernel/contracts/CustomizationPort';
import type { EconomyCommandResult, OfficeWorldState, PlayerProfileState } from '../kernel/ports/officeSave';
import type { DeskLayout } from '../kernel/types/customization';
import type { CommunityGoalState } from '../kernel/types/activity';
import type { SessionUser } from '../kernel/types/identity';
import { connectAchievementsClient, useAchievementsStore } from '../modules/activities/achievements';
import { connectMinigamesClient, useMinigamesStore } from '../modules/activities/minigames';
import { connectQuestsClient, useQuestsStore } from '../modules/activities/quests';
import { connectCommerceClient } from '../modules/commerce';
import { connectCustomizationClient, useCustomizationStore } from '../modules/customization';
import { useWalletStore } from '../modules/economy';
import { canEditDesk, connectOfficeAdminClient, createIdentityPort, getPermissionDeniedReason, useOfficeAdminStore } from '../modules/identity';
import { buildDeskOwnerRegistry, connectInventoryClient, getCatalogItemById, useInventoryStore } from '../modules/inventory';
import { connectGiftsClient, useGiftsStore } from '../modules/social';
import { useNotificationStore } from '../ui/hud/useNotificationStore';
import { audioManager } from '../world/engine/audioManager';
import { useWorldProjection } from '../world/store/useWorldProjection';
import { clock } from './localPersistence';
import { persistenceAdapter } from './persistenceAdapter';
import { createDefaultOfficeWorldState, createEphemeralGuestProfile } from './persistenceDefaults';

let profile = createEphemeralGuestProfile('guest:uninitialized');
let world = createDefaultOfficeWorldState(true);
let activeUser: SessionUser | null = null;
let sessionRevision = 0;
let commandSequence = 0;

export function projectOfficeSnapshot(nextProfile: PlayerProfileState, nextWorld: OfficeWorldState): void {
  profile = nextProfile;
  world = nextWorld;
  const { walletBalance, dailyCaps, transactions, inventory, equippedPet, claimedDeskId } = profile;
  const { activeBadgeId, unlockedAchievements, claimedAchievements, stats } = profile;
  const { quests, questsDateKey, collectedHiddenIdsDateKey, collectedHiddenIds } = profile;
  const { deskLayouts, leaderboards, activeSeasonalEvent, communityGoal } = world;
  const { announcementMessage, guestAccessEnabled, auditLogs } = world;

  useWalletStore.setState({ walletBalance, transactions, dailyCaps });
  useInventoryStore.setState({ inventory, equippedPet });
  useCustomizationStore.setState({ claimedDeskId, deskLayouts });
  useAchievementsStore.setState({ activeBadgeId, unlockedAchievements, claimedAchievements, stats });
  useQuestsStore.setState({
    quests, questsDateKey, collectedHiddenIdsDateKey, collectedHiddenIds, activeSeasonalEvent, communityGoal,
  });
  useMinigamesStore.setState({ leaderboards });
  useOfficeAdminStore.setState({ announcementMessage, guestAccessEnabled, auditLogs });
  useWorldProjection.setState({ deskLayouts, claimedDeskId, activeSeasonalEvent, collectedHiddenIds, collectedHiddenIdsDateKey, equippedPet });
}

export async function hydrateOfficeSession(user: SessionUser): Promise<void> {
  const revision = ++sessionRevision;
  const adapter = persistenceAdapter;
  const [nextProfile, nextWorld] = await Promise.all([
    user.accountType === 'guest'
      ? Promise.resolve(createEphemeralGuestProfile(user.id))
      : adapter.loadPlayerProfile(user.id),
    adapter.loadOfficeWorldState(user.id),
  ]);
  if (revision !== sessionRevision) return;
  activeUser = user;
  projectOfficeSnapshot(nextProfile, nextWorld);
  useWorldProjection.setState({ graphicsQuality: adapter.loadGraphicsQuality(user.id) });
}

export function clearOfficeSession(): void {
  sessionRevision += 1;
  activeUser = null;
  projectOfficeSnapshot(createEphemeralGuestProfile('guest:logged-out'), world);
  useNotificationStore.setState({ toasts: [] });
  useGiftsStore.setState({ recentGiftBurst: null });
}

export function applyLiveDeskLayout(layout: DeskLayout | null, deskId: string): void {
  if (!activeUser) return;
  const deskLayouts = { ...world.deskLayouts };
  if (layout) deskLayouts[deskId] = layout;
  else delete deskLayouts[deskId];
  projectOfficeSnapshot(profile, { ...world, deskLayouts, deskOwners: buildDeskOwnerRegistry(deskLayouts) });
}

export function applyLiveCommunityGoal(communityGoal: CommunityGoalState): void {
  if (activeUser) projectOfficeSnapshot(profile, { ...world, communityGoal });
}

export function readOfficeSnapshot() {
  return { profile, world, sessionUser: activeUser };
}

export function setGraphicsQuality(quality: ReturnType<typeof persistenceAdapter.loadGraphicsQuality>): void {
  persistenceAdapter.saveGraphicsQuality(quality, profile.playerId);
  useWorldProjection.setState({ graphicsQuality: quality });
  const label = { low: 'Thấp', medium: 'Trung bình', high: 'Cao' };
  useNotificationStore.getState().pushToast(`Đã chuyển chất lượng đồ họa: ${label[quality]}`, 'info');
}

const identity = createIdentityPort(() => activeUser);

const customization: CustomizationPort = {
  getDeskLayout: (_actorId, deskId) => world.deskLayouts[deskId],
};

const client: OfficeClientPort = {
  identity,
  clock,
  session: (actorId) => actorId === undefined ? activeUser : identity.getSession(actorId),
  profile: (actorId) => actorId === undefined || actorId === profile.playerId ? profile : createEphemeralGuestProfile(actorId),
  world: () => world,
  deskLayout: customization.getDeskLayout,
  canEditDesk: (actorId, ownerId) => canEditDesk(identity.getSession(actorId), ownerId),
  permissionDeniedReason: getPermissionDeniedReason,
  async submit(command, actorId) {
    const revision = sessionRevision;
    let result: EconomyCommandResult;
    try {
      result = await persistenceAdapter.submitCommand(command, actorId);
    } catch (error) {
      if (persistenceAdapter.mode !== 'cloudflare-d1') throw error;
      return { ok: false, errorVi: error instanceof Error ? error.message : 'Không thể lưu thay đổi.', profile, world };
    }
    if (revision === sessionRevision && activeUser?.id === actorId) {
      projectOfficeSnapshot(result.profile, result.world);
    }
    return result;
  },
  async updateWorld(actorId, patch) {
    const revision = sessionRevision;
    const nextWorld = await persistenceAdapter.updateOfficeWorldState(actorId, patch);
    if (revision === sessionRevision && activeUser?.id === actorId) projectOfficeSnapshot(profile, nextWorld);
    return nextWorld;
  },
  makeCommandKey: (prefix, actorId) =>
    `${prefix}-${clock.now(actorId)}-${++commandSequence}-${Math.random().toString(36).slice(2, 7)}`,
  notify(actorId, message, tone) {
    if (actorId === profile.playerId) useNotificationStore.getState().pushToast(message, tone);
  },
  play(actorId, sound) {
    if (actorId === profile.playerId) audioManager[sound]();
  },
  getItemName: (_actorId, itemId) => getCatalogItemById(itemId)?.nameVi,
};

export function wireOfficeSession(): void {
  connectAchievementsClient(client);
  connectCommerceClient(client);
  connectCustomizationClient(client);
  connectGiftsClient(client);
  connectInventoryClient(client);
  connectMinigamesClient(client);
  connectOfficeAdminClient(client);
  connectQuestsClient(client);
  useWorldProjection.setState({ graphicsQuality: persistenceAdapter.loadGraphicsQuality(profile.playerId) });
  projectOfficeSnapshot(profile, world);
}
