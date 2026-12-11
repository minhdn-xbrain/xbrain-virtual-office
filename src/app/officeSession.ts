import { canonicalFingerprint } from '../../shared/office/commandEvidence';
import { LocalPersistenceAdapter } from '../infrastructure/persistence/LocalPersistenceAdapter';
import { CloudflarePersistenceAdapter } from '../infrastructure/cloudflare/persistence/CloudflarePersistenceAdapter';
import { CloudflareApiError } from '../infrastructure/cloudflare/api';
import { officeBusinessTime, syncOfficeBusinessClock } from './officeBusinessClock';
import type { OfficeCommandRequest, OfficeSnapshot } from '../kernel/ports/officeSave';
import type { PersistencePort } from '../kernel/ports/PersistencePort';
import { DEFAULT_COMMERCE_POLICY } from '../kernel/types/economy';
import type { ActivityKind } from '../kernel/types/activity';
import type { OfficeClientPort } from '../kernel/contracts/OfficeClientPort';
import type { CustomizationPort } from '../kernel/contracts/CustomizationPort';
import type { EconomyCommandResult, OfficeWorldState, PlayerProfileState } from '../kernel/ports/officeSave';
import type { DeskLayout } from '../kernel/types/customization';
import type { CommunityGoalState } from '../kernel/types/activity';
import type { SessionUser } from '../kernel/types/identity';
import { connectAchievementsClient, useAchievementsStore } from '../modules/activities/achievements';
import { connectMinigamesClient, useMinigamesStore } from '../modules/activities/minigames';
import { connectQuestsClient, useQuestsStore } from '../modules/activities/quests';
import { connectCommerceClient, useCommerceStore } from '../modules/commerce';
import { connectCustomizationClient, ownedAvatarCosmetics, useCustomizationStore } from '../modules/customization';
import { useWalletStore } from '../modules/economy';
import {
  canEditDesk,
  connectOfficeAdminClient,
  createIdentityPort,
  getPermissionDeniedReason,
  useOfficeAdminStore,
} from '../modules/identity';
import {
  buildDeskOwnerRegistry,
  connectInventoryClient,
  getItemDefinition,
  reservedInventoryAssets,
  useInventoryStore,
} from '../modules/inventory';
import { connectGiftsClient, useGiftsStore } from '../modules/social';
import { useNotificationStore } from '../ui/hud/useNotificationStore';
import { audioManager } from '../world/engine/audioManager';
import { useWorldProjection } from '../world/store/useWorldProjection';
import { clock } from './localPersistence';
import { persistenceAdapter } from './persistenceAdapter';
import { createDefaultOfficeWorldState, createEphemeralGuestProfile } from '../../shared/world/persistenceDefaults';

let profile = createEphemeralGuestProfile('guest:uninitialized');
let world = createDefaultOfficeWorldState(true);
let activeUser: SessionUser | null = null;
let hydratedAdapter: PersistencePort | undefined;
let sessionRevision = 0;
let projectionRevision = -1;
let wishlistProjectionActor: string | null = null;
let projectionTimestamp = 0;
let latestRefresh: Promise<void> | undefined;
let refreshRequested = false;
const pendingCommands = new Map<string, Promise<EconomyCommandResult>>();
const retryCommands = new Map<string, Pick<OfficeCommandRequest, 'idempotencyKey' | 'interactionId'>>();

function resetCommandSession(): void {
  pendingCommands.clear();
  retryCommands.clear();
}

const retryable = new Set([
  'NETWORK_ERROR',
  'INTERNAL_ERROR',
  'INVALID_RESPONSE',
  'WRITE_CONFLICT',
  'PERSISTENCE_ERROR',
]);

function projectOrdered(snapshot: OfficeSnapshot): void {
  const revision = snapshot.revision ?? projectionRevision;
  const time = snapshot.serverTimestamp ?? projectionTimestamp;
  if (revision < projectionRevision || (revision === projectionRevision && time < projectionTimestamp)) return;
  projectionRevision = revision;
  projectionTimestamp = time;
  syncOfficeBusinessClock(snapshot.serverTimestamp, snapshot.timeZone);
  projectOfficeSnapshot(snapshot.profile, snapshot.world);
}

export function projectOfficeSnapshot(nextProfile: PlayerProfileState, nextWorld: OfficeWorldState): void {
  profile = nextProfile;
  world = nextWorld;
  const { walletBalance, dailyCaps, transactions, inventory, equippedPet, claimedDeskId } = profile;
  const { activeBadgeId, unlockedAchievements, claimedAchievements, stats } = profile;
  const { quests, questsDateKey, collectedHiddenIdsDateKey, collectedHiddenIds } = profile;
  const { deskLayouts, leaderboards, activeSeasonalEvent } = world;
  const communityGoal = {
    ...world.communityGoal,
    claimedByPlayer: profile.communityClaimWeek === world.communityGoal.weekKey,
  };
  const { announcementMessage, guestAccessEnabled, auditLogs } = world;

  useWalletStore.setState({ walletBalance, transactions, dailyCaps });
  if (wishlistProjectionActor === nextProfile.playerId) {
    useGiftsStore.setState({
      assetGifts: nextProfile.assetGifts ?? [],
      acceptsAssetGifts: nextProfile.acceptsAssetGifts ?? true,
      ...(nextProfile.campaignSchedules ? { campaignSchedules: nextProfile.campaignSchedules } : {}),
      ...(nextProfile.campaignAutomaticDelivery === undefined
        ? {}
        : { campaignAutomaticDelivery: nextProfile.campaignAutomaticDelivery }),
    });
    useCommerceStore.setState({
      commercePolicy: world.commercePolicy ?? DEFAULT_COMMERCE_POLICY,
      ...(world.commerceMetrics ? { commerceMetrics: world.commerceMetrics } : {}),
      showcase: nextProfile.showcase ?? null,
      ...(world.publicShowcases ? { publicShowcases: world.publicShowcases } : {}),
      wishlistItemIds: nextProfile.wishlistItemIds ?? [],
      recentShopOrders: nextProfile.recentShopOrders ?? [],
      discoveredCatalogItemIds: nextProfile.discoveredCatalogItemIds ?? [],
      claimedCollectionIds: nextProfile.claimedCollectionIds ?? [],
      marketListings: nextProfile.marketListings ?? [],
      shopOffers: nextProfile.shopOffers ?? [],
    });
  }
  useInventoryStore.setState({
    inventory,
    equippedPet,
    catalogRevisions: world.catalogRevisions ?? [],
    catalogDrafts: wishlistProjectionActor === nextProfile.playerId ? (nextProfile.catalogDrafts ?? []) : [],
    inventoryAssets: wishlistProjectionActor === nextProfile.playerId ? (nextProfile.inventoryAssets ?? []) : [],
    protectedCatalogItemIds:
      wishlistProjectionActor === nextProfile.playerId ? (nextProfile.protectedCatalogItemIds ?? []) : [],
    quickbarItemIds:
      wishlistProjectionActor === nextProfile.playerId
        ? (nextProfile.quickbarItemIds ?? []).filter((id) =>
            inventory.some((entry) => entry.itemId === id && entry.quantity > 0),
          )
        : [],
    favoriteCatalogItemIds:
      wishlistProjectionActor === nextProfile.playerId ? (nextProfile.favoriteCatalogItemIds ?? []) : [],
    reservations:
      wishlistProjectionActor === nextProfile.playerId ? reservedInventoryAssets(profile, world) : new Map(),
  });
  const ownProfile = wishlistProjectionActor === nextProfile.playerId;
  useCustomizationStore.setState({
    claimedDeskId,
    deskLayouts,
    officeMoments: world.officeMoments ?? [],
    deskShowcaseSettings: ownProfile ? nextProfile.deskShowcaseSettings : undefined,
    deskShowcaseVotes: ownProfile ? nextProfile.deskShowcaseVotes : undefined,
    avatarCosmetics: ownProfile
      ? ownedAvatarCosmetics(profile, (id) => getItemDefinition(id, world.catalogRevisions))
      : {},
    avatarLoadouts: ownProfile ? (profile.avatarLoadouts ?? []) : [],
    deskPresets: ownProfile ? (profile.deskPresets ?? []) : [],
    deskPlacementAssetIds: ownProfile ? (profile.deskPlacementAssetIds ?? {}) : {},
  });
  useAchievementsStore.setState({ activeBadgeId, unlockedAchievements, claimedAchievements, stats });
  useQuestsStore.setState({
    quests,
    questsDateKey,
    collectedHiddenIdsDateKey,
    collectedHiddenIds,
    activeSeasonalEvent,
    communityGoal,
  });
  useMinigamesStore.setState({
    leaderboards,
    leaderboardPeriods: world.leaderboardPeriods,
    leaderboardObservation:
      projectionTimestamp > 0 ? { at: projectionTimestamp, timeZone: officeBusinessTime().timeZone } : undefined,
  });
  useOfficeAdminStore.setState({ announcementMessage, guestAccessEnabled, auditLogs });
  useWorldProjection.setState({
    deskLayouts,
    catalogVisualRevision: world.catalogRevisions?.length ?? 0,
    claimedDeskId,
    activeSeasonalEvent,
    collectedHiddenIds,
    collectedHiddenIdsDateKey,
    equippedPet,
  });
}

async function readSnapshot(user: SessionUser, adapter = persistenceAdapter): Promise<OfficeSnapshot> {
  if (adapter.loadSnapshot) return adapter.loadSnapshot(user.id);
  const [profile, world] = await Promise.all([
    user.accountType === 'guest'
      ? Promise.resolve(createEphemeralGuestProfile(user.id))
      : adapter.loadPlayerProfile(user.id),
    adapter.loadOfficeWorldState(user.id),
  ]);
  return { profile, world };
}

export async function hydrateOfficeSession(user: SessionUser): Promise<void> {
  const generation = ++sessionRevision;
  const adapter = persistenceAdapter;
  const switchingActor = profile.playerId !== user.id;
  activeUser = null;
  hydratedAdapter = undefined;
  latestRefresh = undefined;
  refreshRequested = false;
  wishlistProjectionActor = user.id;
  useCommerceStore.setState({
    marketListings: [],
    shopOffers: [],
    showcase: null,
    publicShowcases: [],
    commerceMetrics: null,
    commercePolicy: DEFAULT_COMMERCE_POLICY,
  });
  useGiftsStore.setState({
    assetGifts: [],
    acceptsAssetGifts: true,
    draftGiftRecipient: null,
    campaignSchedules: [],
    campaignAutomaticDelivery: true,
  });
  useInventoryStore.setState({
    protectedCatalogItemIds: [],
    favoriteCatalogItemIds: [],
    quickbarItemIds: [],
    selectedItemId: null,
    inventoryAssets: [],
    reservations: new Map(),
  });
  useCustomizationStore.setState({
    avatarCosmetics: {},
    avatarLoadouts: [],
    deskPresets: [],
    deskPlacementAssetIds: {},
  });
  useCommerceStore.setState({
    wishlistItemIds: [],
    recentShopOrders: [],
    discoveredCatalogItemIds: [],
    claimedCollectionIds: [],
  });
  resetCommandSession();
  projectionRevision = -1;
  projectionTimestamp = 0;
  useMinigamesStore.setState({ leaderboardObservation: undefined });
  if (switchingActor) projectOfficeSnapshot(createEphemeralGuestProfile(user.id), createDefaultOfficeWorldState(true));
  const snapshot = await readSnapshot(user, adapter);
  if (generation !== sessionRevision || adapter !== persistenceAdapter) return;
  hydratedAdapter = adapter;
  activeUser = user;
  projectOrdered(snapshot);
  useWorldProjection.setState({ graphicsQuality: persistenceAdapter.loadGraphicsQuality(user.id) });
}

export function refreshOfficeSession(): Promise<void> {
  const user = activeUser;
  const generation = sessionRevision;
  const adapter = persistenceAdapter;
  if (!user) return Promise.resolve();
  if (latestRefresh) {
    refreshRequested = true;
    return latestRefresh;
  }
  const refresh = (async () => {
    do {
      refreshRequested = false;
      let snapshot: OfficeSnapshot;
      try {
        snapshot = await readSnapshot(user, adapter);
      } catch (error) {
        if (generation !== sessionRevision || adapter !== persistenceAdapter || !refreshRequested) throw error;
        continue;
      }
      if (generation !== sessionRevision || adapter !== persistenceAdapter) return;
      projectOrdered(snapshot);
    } while (generation === sessionRevision && adapter === persistenceAdapter && refreshRequested);
  })();
  latestRefresh = refresh;
  return refresh.finally(() => {
    if (latestRefresh === refresh) latestRefresh = undefined;
  });
}

/** Local snapshots may settle commerce work; only a hydrated Cloudflare session may manually re-read. */
export function getManualCloudflareSnapshotRefresh(actorId: string | undefined): (() => Promise<void>) | undefined {
  const user = activeUser;
  const adapter = persistenceAdapter;
  const generation = sessionRevision;
  if (
    !user ||
    user.id !== actorId ||
    adapter.mode !== 'cloudflare-d1' ||
    !adapter.loadSnapshot ||
    hydratedAdapter !== adapter
  )
    return;

  const sameSession = () => activeUser === user && sessionRevision === generation && persistenceAdapter === adapter;
  return () => {
    if (!sameSession()) throw new Error('Office snapshot session is no longer active.');
    return refreshOfficeSession().then(() => {
      if (!sameSession()) throw new Error('Office snapshot session changed during refresh.');
    });
  };
}

export async function recordLocalActivity(kind: ActivityKind, eventId: string): Promise<void> {
  const generation = sessionRevision;
  const actorId = activeUser?.id;
  const adapter = persistenceAdapter;
  if (!actorId || !(adapter instanceof LocalPersistenceAdapter)) return;
  const result = await adapter.recordActivity(actorId, kind, eventId);
  if (generation === sessionRevision && result.ok) projectOrdered(result);
}

export function clearOfficeSession(): void {
  sessionRevision += 1;
  wishlistProjectionActor = null;
  useCommerceStore.setState({
    marketListings: [],
    shopOffers: [],
    showcase: null,
    publicShowcases: [],
    commerceMetrics: null,
    commercePolicy: DEFAULT_COMMERCE_POLICY,
  });
  useInventoryStore.setState({
    protectedCatalogItemIds: [],
    favoriteCatalogItemIds: [],
    quickbarItemIds: [],
    selectedItemId: null,
    inventoryAssets: [],
  });
  useCommerceStore.setState({
    wishlistItemIds: [],
    recentShopOrders: [],
    discoveredCatalogItemIds: [],
    claimedCollectionIds: [],
  });
  resetCommandSession();
  activeUser = null;
  hydratedAdapter = undefined;
  latestRefresh = undefined;
  refreshRequested = false;
  projectionRevision = -1;
  projectionTimestamp = 0;
  if (persistenceAdapter instanceof LocalPersistenceAdapter) persistenceAdapter.clearGames();
  projectOfficeSnapshot(createEphemeralGuestProfile('guest:logged-out'), world);
  useQuestsStore.getState().resetQuestOperations();
  useNotificationStore.setState({ toasts: [] });
  useGiftsStore.setState({
    recentGiftBurst: null,
    assetGifts: [],
    acceptsAssetGifts: true,
    draftGiftRecipient: null,
    campaignSchedules: [],
    campaignAutomaticDelivery: true,
  });
}

export function applyLiveDeskLayout(layout: DeskLayout | null, deskId: string, revision?: number): void {
  if (!activeUser) return;
  if (revision !== undefined && revision < projectionRevision) return;
  const deskLayouts = { ...world.deskLayouts };
  if (layout) deskLayouts[deskId] = layout;
  else delete deskLayouts[deskId];
  projectOfficeSnapshot(profile, { ...world, deskLayouts, deskOwners: buildDeskOwnerRegistry(deskLayouts) });
  if (revision !== undefined && revision > projectionRevision) {
    projectionRevision = revision;
    void refreshOfficeSession().catch(() => {});
  }
}

export function applyLiveOfficeMoments(
  moments: import('../kernel/types/officeMoment').OfficeMoment[],
  revision: number,
): void {
  if (!activeUser || revision < projectionRevision) return;
  projectOfficeSnapshot(profile, { ...world, officeMoments: moments });
  if (revision > projectionRevision) {
    projectionRevision = revision;
    void refreshOfficeSession().catch(() => {});
  }
}

export function applyLiveCommunityGoal(communityGoal: CommunityGoalState, revision?: number): void {
  if (revision !== undefined) {
    if (revision > projectionRevision) void refreshOfficeSession().catch(() => {});
    return;
  }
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
  games() {
    const adapter = persistenceAdapter;
    if (adapter instanceof LocalPersistenceAdapter || adapter instanceof CloudflarePersistenceAdapter) return adapter;
    throw new Error('Trò chơi không khả dụng.');
  },
  session: (actorId) => (actorId === undefined ? activeUser : identity.getSession(actorId)),
  profile: (actorId) =>
    actorId === undefined || actorId === profile.playerId ? profile : createEphemeralGuestProfile(actorId),
  world: () => world,
  deskLayout: customization.getDeskLayout,
  canEditDesk: (actorId, ownerId) => canEditDesk(identity.getSession(actorId), ownerId),
  permissionDeniedReason: getPermissionDeniedReason,
  async submit(command, actorId) {
    const generation = sessionRevision;
    const stale = (): EconomyCommandResult => ({ ok: false, errorCode: 'SESSION_CHANGED', profile, world });
    if (activeUser?.id !== actorId) return stale();
    const fingerprint = canonicalFingerprint(command.type, command.payload);
    const key = command.type === 'PURCHASE_CART' ? `${command.idempotencyKey}:${fingerprint}` : fingerprint;
    const pending = pendingCommands.get(key);
    if (pending) {
      const result = await pending;
      return { ...result, deduplicated: true, errorVi: undefined };
    }

    const retried = retryCommands.get(key);
    const request = retried ? { ...command, ...retried } : command;
    const adapter = persistenceAdapter;
    const operation: Promise<EconomyCommandResult> = (async () => {
      let result: EconomyCommandResult;
      try {
        result = await adapter.submitCommand(request, actorId);
      } catch (error) {
        result = {
          ok: false,
          errorCode: error instanceof CloudflareApiError ? error.code : 'PERSISTENCE_ERROR',
          errorVi: error instanceof Error ? error.message : 'Không thể lưu thay đổi.',
          profile,
          world,
        };
      }
      if (generation !== sessionRevision || activeUser?.id !== actorId) return stale();
      if (result.errorCode === 'DESK_LAYOUT_CONFLICT' || result.errorCode === 'SHOP_PRICE_CHANGED') {
        await refreshOfficeSession().catch(() => {});
        if (generation !== sessionRevision || activeUser?.id !== actorId) return stale();
      }
      if (result.errorCode && retryable.has(result.errorCode)) {
        if (retryCommands.size >= 128) retryCommands.delete(retryCommands.keys().next().value!);
        retryCommands.set(key, { idempotencyKey: request.idempotencyKey, interactionId: request.interactionId });
      } else retryCommands.delete(key);
      if (result.ok) projectOrdered(result);
      return result;
    })();
    pendingCommands.set(key, operation);
    try {
      return await operation;
    } finally {
      if (pendingCommands.get(key) === operation) pendingCommands.delete(key);
    }
  },
  async updateWorld(actorId, patch) {
    const generation = sessionRevision;
    const nextWorld = await persistenceAdapter.updateOfficeWorldState(actorId, patch);
    if (generation === sessionRevision && activeUser?.id === actorId) await refreshOfficeSession();
    return nextWorld;
  },
  makeCommandKey: (prefix) => `${prefix}:${crypto.randomUUID()}`,
  notify(actorId, message, tone, meta) {
    if (actorId === profile.playerId) useNotificationStore.getState().pushToast(message, tone, meta);
  },
  play(actorId, sound) {
    if (actorId === profile.playerId) audioManager[sound]();
  },
  getItemName: (_actorId, itemId) => getItemDefinition(itemId, world.catalogRevisions)?.nameVi,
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
