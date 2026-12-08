import { appendProgressMoments } from '../../../shared/world/officeMoments';
import {
  applyPlacedItemMutation,
  interactWithPlacedItem,
  officeItemFixtures,
} from '../../../shared/world/worldItemAuthority';
import { blockKey, type WorldBlock, type WorldEntity } from '../../../shared/multiplayer/types/world';
import { isWorldObject, type WorldObject } from '../../../shared/world/objects';
import { executeWorldCommand } from '../../../shared/world/worldCommandService';
import { DEFAULT_OFFICE_ZONE_DEFINITION, DEFAULT_OFFICE_ZONE_INSTANCE_ID } from '../../../shared/world/zone';
import type {
  LocalWorldActionOutcome,
  LocalWorldItemsPort,
  LocalZoneWorldSnapshot,
} from '../../kernel/contracts/LocalWorldItemsPort';
import type { InventoryAsset } from '../../kernel/types/inventoryAsset';
import { isItemInstanceState, type ItemInstanceState } from '../../kernel/types/itemBehavior';
import { OFFICE_MEETING_DOOR } from '../../world/map/officeMapData';
import { prepareAssetAdminOperation } from '../../../shared/office/assetAdminOperation';
import {
  isShopOfferCommand,
  offerGiftRelease,
  prepareShopOfferOperation,
  projectShopOffers,
} from '../../../shared/office/shopOfferOperation';
import type { ShopOffer } from '../../kernel/types/shopOffer';
import { isMarketCommand, prepareMarketOperation, projectMarket } from '../../../shared/office/marketOperation';
import { inventoryFromAssets, migrateInventoryAssets } from '../../modules/inventory';
import type { MarketListing } from '../../kernel/types/marketplace';
import { hasPermission } from '../../modules/identity';
import { computeLocalCommerceMetrics, localShowcases } from '../../modules/commerce';
import { prepareCampaignSchedule } from '../../../shared/office/giftCampaignScheduleOperation';
import { campaignScheduleSummary, type GiftCampaignSchedule } from '../../kernel/types/giftCampaignSchedule';
import { isGiftCampaignSchedule } from './officeSaveValidation';
import { prepareGiftCampaign } from '../../../shared/office/giftCampaignOperation';
import { isAssetCommand, prepareAssetGiftOperation, projectGiftBox } from '../../../shared/office/assetGiftOperation';
import type { AssetGift, AssetGiftParty } from '../../kernel/types/assetGift';
import {
  canonicalFingerprint,
  businessKeyForClaim,
  validateEvidence,
  verifyActivity,
  verifyCommunityGoal,
  verifyGame,
  verifyHiddenObject,
  type CommandContext,
  type CommandEvidence,
  type InteractionPose,
} from '../../../shared/office/commandEvidence';
import {
  canRunOfficeCommand,
  isOfficeCommand,
  runtimeCommandPolicies,
} from '../../../shared/office/runtimeCommandPolicy';
import { normalizeCommunityGoal } from '../../modules/activities/quests';
import { getIsoWeekKey } from '../../kernel/types/dateKeys';
import type { ActivityKind } from '../../kernel/types/activity';
import type { SessionUser } from '../../kernel/types/identity';
import type { GameSessionPort } from '../../kernel/ports/GameSessionPort';
import type { GameInput } from '../../kernel/types/gameSession';
import type { MiniGameId } from '../../kernel/types/activity';
import { LocalGameSessions } from './LocalGameSessions';
import type { ClockPort } from '../../kernel/ports/ClockPort';
import {
  SCHEMA_VERSION,
  type EconomyCommandEnvelope,
  type EconomyCommandResult,
  type OfficeCommandRequest,
  type OfficeWorldPatch,
  type OfficeWorldState,
  type PlayerProfileState,
} from '../../kernel/ports/officeSave';
import type { PersistencePort } from '../../kernel/ports/PersistencePort';
import type { AchievementId } from '../../kernel/types/activity';
import type { EmployeeId } from '../../kernel/types/actor';
import type { DailyCapsState } from '../../kernel/types/economy';
import type { GraphicsQuality } from '../../kernel/types/world';
import { isAssetGift, isMarketListing, isOfficeWorld, isPlayerProfile } from './officeSaveValidation';
import {
  GRAPHICS_STORAGE_KEY,
  PROFILE_STORAGE_PREFIX,
  readSchemaRecord,
  isRecord,
  withBrandStorageKeys,
  WORLD_STORAGE_KEY,
} from './storageSchema';

const COMMIT_KEY = `${WORLD_STORAGE_KEY}.commit`;
type Receipt = Pick<EconomyCommandResult, 'coinsDelta' | 'meta'> & { fingerprint: string };
type LocalHeldAsset = { ownerId: string; assetId: string; asset: InventoryAsset };
type LocalWorldActionReceipt = {
  fingerprint: string;
  inventoryChanged?: boolean;
  objectId?: string;
  objectRevision?: number;
};
interface LocalCommit {
  schemaVersion: typeof SCHEMA_VERSION;
  revision: number;
  world?: OfficeWorldState;
  fixtureStates?: Record<string, ItemInstanceState>;
  worldObjects?: Record<string, WorldObject>;
  worldObjectHolds?: Record<string, LocalHeldAsset>;
  worldEntities?: Record<string, WorldEntity>;
  worldEntityHolds?: Record<string, LocalHeldAsset>;
  worldBlocks?: Record<string, WorldBlock>;
  worldChunks?: Record<string, number>;
  worldActionReceipts?: Record<string, Record<string, LocalWorldActionReceipt>>;
  players: Record<string, PlayerProfileState>;
  assetGifts?: Record<string, AssetGift>;
  giftCampaignSchedules?: Record<string, GiftCampaignSchedule>;
  marketListings?: Record<string, MarketListing>;
  shopOffers?: Record<string, ShopOffer>;
  shopOfferUsage?: Record<string, number>;
  receipts: Record<string, Record<string, Receipt>>;
  entitlements: Record<string, Record<string, true>>;
}
const emptyCommit = (): LocalCommit => ({
  schemaVersion: SCHEMA_VERSION,
  revision: 0,
  players: {},
  receipts: {},
  entitlements: {},
});

const UNBOUND_ACTOR = 'guest:uninitialized';

export interface OfficeSaveRules {
  clock: ClockPort;
  deskOwners(layouts: OfficeWorldState['deskLayouts']): OfficeWorldState['deskOwners'];
  createGuest(actorId: EmployeeId, now?: number, timeZone?: string): PlayerProfileState;
  createProfile(actorId: EmployeeId, now: number, timeZone?: string): PlayerProfileState;
  createWorld(supportsDemoNPCs: boolean, now: number, timeZone?: string): OfficeWorldState;
  normalizeQuests(profile: PlayerProfileState, now: number, timeZone?: string): PlayerProfileState;
  normalizeCaps(caps: DailyCapsState, now: number, timeZone?: string): DailyCapsState;
  evaluateAchievements(profile: PlayerProfileState): AchievementId[];
  parseGraphicsQuality(value: string | null): GraphicsQuality;
  applyCommand(
    profile: PlayerProfileState,
    world: OfficeWorldState,
    command: EconomyCommandEnvelope,
    now: number,
    timeZone?: string,
  ): EconomyCommandResult;
}

export interface LocalPersistenceAdapterOptions {
  supportsDemoNPCs?: boolean;
  clock?: ClockPort;
  timeZone?: string;
  currentSession?: () => SessionUser | null;
  findAssetGiftRecipient?: (username: string) => Promise<AssetGiftParty | null>;
  findAssetGiftRecipientById?: (id: string) => Promise<AssetGiftParty | null>;
  isMarketSellerActive?: (id: string) => Promise<boolean>;
  position?: (actorId: string) => InteractionPose | null;
  currentActorId?: () => EmployeeId | undefined;
  /** Optional custom storage backend for deterministic unit tests */
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
}

function getSafeStorage(
  custom?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  if (custom !== undefined) return custom;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export class LocalPersistenceAdapter implements PersistencePort, GameSessionPort, LocalWorldItemsPort {
  public readonly mode = 'local-storage' as const;
  private readonly supportsDemoNPCs: boolean;
  private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  private writeQueue: Promise<void> = Promise.resolve();
  private readonly memoryFallback = new Map<string, string>();
  private readonly memoryOnlyKeys = new Set<string>();
  private readonly games: LocalGameSessions;
  private readonly getActorId: () => EmployeeId;

  constructor(
    private readonly rules: OfficeSaveRules,
    private readonly options?: LocalPersistenceAdapterOptions,
  ) {
    this.supportsDemoNPCs = options?.supportsDemoNPCs ?? true;
    this.storage = withBrandStorageKeys(getSafeStorage(options?.storage));
    this.getActorId = () => options?.currentActorId?.() ?? UNBOUND_ACTOR;
    this.games = new LocalGameSessions(rules.clock, this.getActorId, this.storage);
  }

  startGame(actorId: string, gameId: MiniGameId, operationId: string) {
    return this.enqueue(() => this.games.startGame(actorId, gameId, operationId));
  }

  playGame(actorId: string, sessionId: string, sequence: number, input: GameInput) {
    return this.enqueue(() => this.games.playGame(actorId, sessionId, sequence, input));
  }

  clearGames(): void {
    this.games.clear();
  }

  private get timeZone(): string | undefined {
    return this.options?.timeZone;
  }

  private readCommit(): LocalCommit {
    const saved = readSchemaRecord(this.readRaw(COMMIT_KEY));
    if (!saved) return emptyCommit();
    if (
      !isRecord(saved.players) ||
      !isRecord(saved.receipts) ||
      !isRecord(saved.entitlements) ||
      typeof saved.revision !== 'number' ||
      (saved.world && !isOfficeWorld(saved.world)) ||
      (saved.fixtureStates !== undefined &&
        (!isRecord(saved.fixtureStates) ||
          Object.keys(saved.fixtureStates).length > 64 ||
          !Object.entries(saved.fixtureStates).every(
            ([id, state]) => isItemInstanceState(state) && id === state.id,
          ))) ||
      (saved.giftCampaignSchedules !== undefined &&
        (!isRecord(saved.giftCampaignSchedules) ||
          !Object.entries(saved.giftCampaignSchedules).every(
            ([id, row]) => isGiftCampaignSchedule(row) && row.id === id,
          ))) ||
      (saved.assetGifts !== undefined &&
        (!isRecord(saved.assetGifts) ||
          !Object.entries(saved.assetGifts).every(([id, gift]) => isAssetGift(gift) && gift.id === id))) ||
      (saved.marketListings !== undefined &&
        (!isRecord(saved.marketListings) ||
          !Object.entries(saved.marketListings).every(
            ([id, listing]) => isMarketListing(listing) && listing.id === id,
          )))
    ) {
      // Fall back to standalone records without modifying the invalid commit during a read.
      return emptyCommit();
    }
    return saved as unknown as LocalCommit;
  }

  private writeCommit(commit: LocalCommit): void {
    const raw = JSON.stringify(commit);
    if (this.storage) this.storage.setItem(COMMIT_KEY, raw);
    else this.memoryFallback.set(COMMIT_KEY, raw);
  }

  private readRaw(key: string): string | null {
    if (this.storage && !this.memoryOnlyKeys.has(key)) {
      try {
        return this.storage.getItem(key);
      } catch {
        return this.memoryFallback.get(key) ?? null;
      }
    }
    return this.memoryFallback.get(key) ?? null;
  }

  private writeRaw(key: string, value: string): void {
    this.memoryFallback.set(key, value);
    if (this.storage) {
      try {
        this.storage.setItem(key, value);
        this.memoryOnlyKeys.delete(key);
      } catch {
        this.memoryOnlyKeys.add(key);
      }
    }
  }

  async loadPlayerProfile(playerId: EmployeeId = this.getActorId()): Promise<PlayerProfileState> {
    if (playerId.startsWith('guest:')) {
      return this.rules.createGuest(playerId, this.rules.clock.now(playerId), this.timeZone);
    }
    const key = `${PROFILE_STORAGE_PREFIX}${playerId}`;
    const now = this.rules.clock.now(playerId);
    const commit = this.readCommit();
    const records = commit.players;
    const assetGifts = projectGiftBox(Object.values(commit.assetGifts ?? {}), playerId);
    const marketListings = projectMarket(Object.values(commit.marketListings ?? {}), playerId);
    const shopOffers = projectShopOffers(Object.values(commit.shopOffers ?? {}), now);
    const saved = Object.hasOwn(records, playerId) ? records[playerId] : readSchemaRecord(this.readRaw(key));
    if (!isPlayerProfile(saved, playerId)) {
      const profile = this.rules.createProfile(playerId, now, this.timeZone);
      const inventoryAssets = migrateInventoryAssets(playerId, profile.inventory, 'starter');
      this.writeRaw(key, JSON.stringify({ ...profile, inventoryAssets }));
      return { ...profile, inventoryAssets, assetGifts, marketListings, shopOffers };
    }

    const inventoryAssets = saved.inventoryAssets ?? migrateInventoryAssets(playerId, saved.inventory);
    const profile = this.rules.normalizeQuests(
      {
        ...saved,
        inventoryAssets,
        inventory: inventoryFromAssets(inventoryAssets),
        walletBalance: Math.max(0, Math.floor(saved.walletBalance)),
        dailyCaps: this.rules.normalizeCaps(saved.dailyCaps, now, this.timeZone),
      },
      now,
      this.timeZone,
    );
    const previousClaim = profile.transactions.find(({ source }) => source === 'community_goal');
    const communityClaimWeek =
      profile.communityClaimWeek ?? (previousClaim && getIsoWeekKey(previousClaim.createdAt, this.timeZone));
    return {
      ...profile,
      assetGifts,
      marketListings,
      shopOffers,
      ...(communityClaimWeek ? { communityClaimWeek } : {}),
      unlockedAchievements: this.rules.evaluateAchievements(profile),
    };
  }

  async loadOfficeWorldState(actorId: EmployeeId = this.getActorId()): Promise<OfficeWorldState> {
    const saved = this.readCommit().world ?? readSchemaRecord(this.readRaw(WORLD_STORAGE_KEY));
    const now = this.rules.clock.now(actorId);
    if (isOfficeWorld(saved))
      return { ...saved, communityGoal: normalizeCommunityGoal(saved.communityGoal, now, this.timeZone) };

    const world = this.rules.createWorld(this.supportsDemoNPCs, now, this.timeZone);
    this.writeRaw(WORLD_STORAGE_KEY, JSON.stringify(world));
    return world;
  }

  private campaignSummaries(commit: LocalCommit, owner: string) {
    return Object.values(commit.giftCampaignSchedules ?? {})
      .filter((row) => row.ownerId === owner)
      .sort((a, b) => Number(b.status === 'scheduled') - Number(a.status === 'scheduled') || b.at - a.at)
      .slice(0, 100)
      .map(campaignScheduleSummary);
  }

  loadSnapshot(actorId: EmployeeId) {
    return this.enqueue(async () => {
      const user = this.options?.currentSession?.();
      const at = this.rules.clock.now(actorId);
      if (user?.id === actorId && user.accountType === 'employee') {
        const commit = this.readCommit();
        if (hasPermission(user, 'admin.gift.campaign')) {
          const due = Object.values(commit.giftCampaignSchedules ?? {})
            .filter((row) => row.ownerId === actorId && row.status === 'scheduled' && row.at <= at)
            .sort((a, b) => a.at - b.at)
            .slice(0, 10);
          for (const row of due) {
            if (this.options?.currentActorId && this.getActorId() !== actorId) break;
            await this.execute(
              {
                type: 'MANAGE_GIFT_CAMPAIGN',
                playerId: actorId,
                clientTimestamp: at,
                idempotencyKey: `campaign:deliver:${row.id}`,
                payload: { action: 'deliver', id: row.id },
              },
              actorId,
            );
          }
        }
        const dueGifts = Object.values(commit.assetGifts ?? {})
          .filter(
            (gift) =>
              gift.status === 'pending' &&
              gift.expiresAt <= at &&
              (gift.sender.id === actorId || gift.recipient.id === actorId),
          )
          .slice(0, 10);
        const dueListings = Object.values(commit.marketListings ?? {})
          .filter((listing) => listing.status === 'open' && listing.expiresAt <= at && listing.sellerId === actorId)
          .slice(0, 10);
        for (const gift of dueGifts) {
          if (this.options?.currentActorId && this.getActorId() !== actorId) break;
          await this.execute(
            {
              type: 'SETTLE_ASSET_GIFT',
              playerId: actorId,
              clientTimestamp: at,
              idempotencyKey: `expire:gift:${gift.id}`,
              payload: { giftId: gift.id, decision: 'reclaim-expired' },
            },
            actorId,
          );
        }
        for (const listing of dueListings) {
          if (this.options?.currentActorId && this.getActorId() !== actorId) break;
          await this.execute(
            {
              type: 'SETTLE_MARKET_ITEM',
              playerId: actorId,
              clientTimestamp: at,
              idempotencyKey: `expire:market:${listing.id}`,
              payload: { listingId: listing.id, decision: 'reclaim-expired' },
            },
            actorId,
          );
        }
      }
      const profile = await this.loadPlayerProfile(actorId);
      const world = await this.loadOfficeWorldState(actorId);
      const commerceData = this.readCommit();
      return {
        profile:
          hasPermission(user ?? null, 'admin.gift.campaign') && user?.id === actorId
            ? { ...profile, campaignSchedules: this.campaignSummaries(commerceData, actorId) }
            : profile,
        world: {
          ...world,
          ...(hasPermission(user ?? null, 'admin.economy.manage') && user?.id === actorId
            ? {
                commerceMetrics: computeLocalCommerceMetrics(
                  [profile, ...Object.values(commerceData.players).filter((player) => player.playerId !== actorId)],
                  Object.values(commerceData.assetGifts ?? {}),
                  Object.values(commerceData.marketListings ?? {}),
                  at,
                ),
              }
            : {}),
          publicShowcases:
            user?.accountType !== 'employee'
              ? []
              : localShowcases([
                  profile,
                  ...Object.values(this.readCommit().players).filter((entry) => entry.playerId !== actorId),
                ]),
        },
        revision: this.readCommit().revision,
        serverTimestamp: at,
        timeZone: this.timeZone,
      };
    });
  }

  saveOfficeWorldState(world: OfficeWorldState, _actorId: EmployeeId = this.getActorId()): Promise<void> {
    return this.enqueue(() => this.writeWorld(world));
  }

  updateOfficeWorldState(actorId: EmployeeId, patch: OfficeWorldPatch): Promise<OfficeWorldState> {
    return this.enqueue(async () => {
      const current = await this.loadOfficeWorldState(actorId);
      const { auditEntry, ...settings } = patch;
      const world = {
        ...current,
        ...settings,
        auditLogs: [...current.auditLogs, auditEntry].slice(-250),
      };
      this.writeWorld(world);
      return world;
    });
  }

  private writeWorld(world: OfficeWorldState): void {
    const { publicShowcases: _derived, commerceMetrics: _metrics, ...persisted } = world;
    const normalized: OfficeWorldState = {
      ...persisted,
      deskOwners: this.rules.deskOwners(world.deskLayouts),
      auditLogs: world.auditLogs.slice(-250),
    };
    const commit = this.readCommit();
    this.writeCommit({ ...commit, revision: commit.revision + 1, world: normalized });
  }

  loadGraphicsQuality(_actorId: EmployeeId = this.getActorId()): GraphicsQuality {
    const saved = readSchemaRecord(this.readRaw(GRAPHICS_STORAGE_KEY));
    const quality = saved?.quality;
    return this.rules.parseGraphicsQuality(typeof quality === 'string' ? quality : null);
  }

  saveGraphicsQuality(quality: GraphicsQuality, _actorId: EmployeeId = this.getActorId()): void {
    this.writeRaw(GRAPHICS_STORAGE_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, quality }));
  }

  private enqueue<T>(operation: () => T | Promise<T>): Promise<T> {
    const pending = this.writeQueue.then(() => {
      if (this.storage && typeof navigator !== 'undefined' && navigator.locks) {
        return navigator.locks.request(COMMIT_KEY, async () => operation());
      }
      if (this.storage && typeof window !== 'undefined' && this.options?.storage === undefined) {
        throw new Error('Trình duyệt không hỗ trợ lưu trạng thái văn phòng an toàn.');
      }
      return operation();
    });
    this.writeQueue = pending.then(
      () => undefined,
      () => undefined,
    );
    return pending;
  }

  async loadWorldFixtures() {
    const saved = this.readCommit().fixtureStates;
    return officeItemFixtures().map((fixture) => {
      const instance = saved?.[fixture.id];
      return isItemInstanceState(instance) &&
        instance.id === fixture.id &&
        instance.definitionVersion === fixture.itemDefinitionVersion
        ? { ...fixture, instance }
        : fixture;
    });
  }

  interactWithItem(...[actorId, position, key, action]: Parameters<LocalWorldItemsPort['interactWithItem']>) {
    return this.enqueue(async () => {
      const user = this.options?.currentSession?.();
      if (this.options?.currentSession && (user?.id !== actorId || !hasPermission(user, 'world.interact.basic'))) {
        return { ok: false, error: 'WORLD_FORBIDDEN' };
      }
      const commit = this.readCommit();
      const receipts = commit.receipts[actorId] ?? {};
      const receiptKey = `@item:${key}`;
      const fingerprint = canonicalFingerprint('item-behavior', action);
      const prior = receipts[receiptKey];
      if (prior) return prior.fingerprint === fingerprint ? { ok: true } : { ok: false, error: 'IDEMPOTENCY_CONFLICT' };

      const world = await this.loadOfficeWorldState(actorId);
      const fixture = (await this.loadWorldFixtures()).find(({ id }) => id === action.instanceId);
      const profile = fixture || actorId.startsWith('guest:') ? undefined : await this.loadPlayerProfile(actorId);
      const result = interactWithPlacedItem(
        actorId,
        position,
        action,
        world,
        profile,
        fixture,
        this.rules.clock.now(actorId),
      );
      if (!result.ok) return result;
      const revision = commit.revision + 1;
      this.writeCommit({
        ...commit,
        revision,
        world: result.layout ? applyPlacedItemMutation(world, result.layout) : world,
        ...(result.fixture?.instance
          ? { fixtureStates: { ...commit.fixtureStates, [result.fixture.id]: result.fixture.instance } }
          : {}),
        ...(result.layout && result.profile ? { players: { ...commit.players, [actorId]: result.profile } } : {}),
        receipts: { ...commit.receipts, [actorId]: { ...receipts, [receiptKey]: { fingerprint } } },
      });
      return { ...result, revision };
    });
  }

  async loadZoneWorldState(zoneInstanceId = DEFAULT_OFFICE_ZONE_INSTANCE_ID): Promise<LocalZoneWorldSnapshot> {
    const commit = this.readCommit();
    const fixtures = (await this.loadWorldFixtures()).map((fixture) => ({
      ...fixture,
      zoneInstanceId,
    }));
    const defaultDoor: WorldEntity = {
      ...OFFICE_MEETING_DOOR,
      zoneInstanceId,
      rotationY: -Math.PI / 2,
      kind: 'door',
      active: true,
    };
    const storedEntities = Object.values(commit.worldEntities ?? {}).filter(
      (entity) => (entity.zoneInstanceId ?? DEFAULT_OFFICE_ZONE_INSTANCE_ID) === zoneInstanceId,
    );
    const hasDoor = storedEntities.some((entity) => entity.id === defaultDoor.id);
    const entities = hasDoor ? storedEntities : [defaultDoor, ...storedEntities];
    const objects = Object.values(commit.worldObjects ?? {}).filter(
      (obj): obj is WorldObject => isWorldObject(obj) && obj.zoneInstanceId === zoneInstanceId,
    );
    const blocks = Object.values(commit.worldBlocks ?? {}).filter(
      (block) => (block.zoneInstanceId ?? DEFAULT_OFFICE_ZONE_INSTANCE_ID) === zoneInstanceId,
    );
    const chunks = { ...(commit.worldChunks ?? {}) };

    return {
      zoneInstanceId,
      revision: commit.revision,
      fixtures,
      entities,
      objects,
      chunks,
      blocks,
    };
  }

  applyWorldAction(
    ...[user, player, players, key, action]: Parameters<NonNullable<LocalWorldItemsPort['applyWorldAction']>>
  ): Promise<LocalWorldActionOutcome> {
    return this.enqueue(async () => {
      const configuredUser = this.options?.currentSession?.();
      const effectiveUser = configuredUser ?? user;
      if (this.options?.currentSession && configuredUser?.id !== player.id) {
        return { ok: false, error: 'WORLD_FORBIDDEN' };
      }

      const commit = this.readCommit();
      const actorReceipts = commit.worldActionReceipts?.[effectiveUser.id] ?? {};
      const fingerprint = JSON.stringify(action);
      const prior = actorReceipts[key];
      if (prior) {
        return prior.fingerprint === fingerprint
          ? {
              ok: true,
              inventoryChanged: prior.inventoryChanged,
              objectId: prior.objectId,
              objectRevision: prior.objectRevision,
            }
          : { ok: false, error: 'IDEMPOTENCY_CONFLICT' };
      }

      const zoneInstanceId = DEFAULT_OFFICE_ZONE_INSTANCE_ID;
      const now = this.rules.clock.now(effectiveUser.id);
      const zoneSnapshot = await this.loadZoneWorldState(zoneInstanceId);
      const world = await this.loadOfficeWorldState(effectiveUser.id);
      const actorProfile =
        effectiveUser.accountType === 'employee' && !effectiveUser.id.startsWith('guest:')
          ? await this.loadPlayerProfile(effectiveUser.id)
          : undefined;

      const fixturesMap = new Map(zoneSnapshot.fixtures.map((f) => [f.id, f]));
      const entitiesMap = new Map<string, WorldEntity>();
      for (const e of zoneSnapshot.entities) entitiesMap.set(e.id, e);
      for (const f of zoneSnapshot.fixtures) entitiesMap.set(f.id, f);
      const objectsMap = new Map(zoneSnapshot.objects.map((o) => [o.id, o]));
      const blocksMap = new Map(zoneSnapshot.blocks.map((b) => [blockKey(b), b]));

      const outcome = await executeWorldCommand({
        user: effectiveUser,
        player,
        action,
        now,
        world,
        actorProfile,
        state: {
          zoneInstanceId,
          zone: DEFAULT_OFFICE_ZONE_DEFINITION,
          players,
          entities: entitiesMap,
          fixtures: fixturesMap,
          objects: objectsMap,
          blocks: blocksMap,
        },
        loadOwnerProfile: async (ownerId) => {
          if (ownerId.startsWith('guest:')) return undefined;
          return this.loadPlayerProfile(ownerId);
        },
        readHeldEntityAsset: async (entityId) => commit.worldEntityHolds?.[entityId] ?? null,
        readHeldObjectAsset: async (objectId) => commit.worldObjectHolds?.[objectId] ?? null,
      });

      if (!outcome.ok) return outcome;

      const { mutation } = outcome;
      const nextRevision = commit.revision + 1;

      const nextFixtureStates = { ...(commit.fixtureStates ?? {}) };
      const nextWorldEntities = { ...(commit.worldEntities ?? {}) };
      const nextEntityHolds = { ...(commit.worldEntityHolds ?? {}) };
      const nextWorldObjects = { ...(commit.worldObjects ?? {}) };
      const nextObjectHolds = { ...(commit.worldObjectHolds ?? {}) };
      const nextWorldBlocks = { ...(commit.worldBlocks ?? {}) };
      const nextWorldChunks = { ...(commit.worldChunks ?? {}) };
      const nextPlayers = { ...commit.players };

      const stripProfile = (p: PlayerProfileState): PlayerProfileState => ({
        ...p,
        assetGifts: undefined,
        marketListings: undefined,
        shopOffers: undefined,
        campaignSchedules: undefined,
      });

      if (mutation.nextActorProfile) {
        nextPlayers[mutation.nextActorProfile.playerId] = stripProfile(mutation.nextActorProfile);
      }
      if (mutation.nextOwnerProfile) {
        nextPlayers[mutation.nextOwnerProfile.playerId] = stripProfile(mutation.nextOwnerProfile);
      }
      if (mutation.entity) {
        if (mutation.entity.kind === 'fixture' && mutation.entity.instance) {
          nextFixtureStates[mutation.entity.id] = mutation.entity.instance;
        } else {
          nextWorldEntities[mutation.entity.id] = mutation.entity;
          if (mutation.entity.kind === 'item' && mutation.heldEntityAsset && mutation.entity.ownerId) {
            nextEntityHolds[mutation.entity.id] = {
              ownerId: mutation.entity.ownerId,
              assetId: mutation.heldEntityAsset.assetId,
              asset: mutation.heldEntityAsset,
            };
          }
        }
      }
      if (mutation.removeEntityId) {
        delete nextWorldEntities[mutation.removeEntityId];
        delete nextEntityHolds[mutation.removeEntityId];
      }
      if (mutation.object) {
        nextWorldObjects[mutation.object.id] = mutation.object;
        if (mutation.heldObjectAsset) {
          nextObjectHolds[mutation.object.id] = {
            ownerId: mutation.object.ownerId,
            assetId: mutation.heldObjectAsset.assetId,
            asset: mutation.heldObjectAsset,
          };
        }
      }
      if (mutation.removeObjectId) {
        delete nextWorldObjects[mutation.removeObjectId];
        delete nextObjectHolds[mutation.removeObjectId];
      }
      if (mutation.chunkId) {
        nextWorldChunks[mutation.chunkId] = nextRevision;
        if (mutation.block) nextWorldBlocks[blockKey(mutation.block)] = mutation.block;
        if (mutation.removeBlockKey) delete nextWorldBlocks[mutation.removeBlockKey];
      }

      const nextWorld = mutation.nextWorld ?? world;

      this.writeCommit({
        ...commit,
        revision: nextRevision,
        world: nextWorld,
        fixtureStates: nextFixtureStates,
        worldEntities: nextWorldEntities,
        worldEntityHolds: nextEntityHolds,
        worldObjects: nextWorldObjects,
        worldObjectHolds: nextObjectHolds,
        worldBlocks: nextWorldBlocks,
        worldChunks: nextWorldChunks,
        players: nextPlayers,
        worldActionReceipts: {
          ...(commit.worldActionReceipts ?? {}),
          [effectiveUser.id]: {
            ...actorReceipts,
            [key]: {
              fingerprint,
              inventoryChanged: outcome.inventoryChanged,
              objectId: outcome.objectId,
              objectRevision: outcome.objectRevision,
            },
          },
        },
      });

      return {
        ok: true,
        inventoryChanged: outcome.inventoryChanged,
        layout: mutation.layout,
        fixture: mutation.entity?.kind === 'fixture' ? mutation.entity : undefined,
        entity: mutation.entity?.kind !== 'fixture' ? mutation.entity : undefined,
        removeEntityId: mutation.removeEntityId,
        object: mutation.object,
        removeObjectId: mutation.removeObjectId,
        chunkId: mutation.chunkId,
        block: mutation.block,
        removeBlockKey: mutation.removeBlockKey,
        objectId: outcome.objectId,
        objectRevision: outcome.objectRevision,
        revision: nextRevision,
      };
    });
  }

  submitCommand(command: OfficeCommandRequest, actorId: EmployeeId = command.playerId): Promise<EconomyCommandResult> {
    return this.enqueue(() => this.execute(command, actorId));
  }

  recordActivity(actorId: EmployeeId, kind: ActivityKind, eventId: string): Promise<EconomyCommandResult> {
    return this.enqueue(() =>
      this.execute(
        {
          type: 'RECORD_ACTIVITY_EVENT',
          payload: { kind },
          playerId: actorId,
          idempotencyKey: `@activity:${kind}:${eventId}`,
          clientTimestamp: 0,
        },
        actorId,
        { kind, eventId },
      ),
    );
  }

  private async execute(
    command: OfficeCommandRequest,
    actorId: EmployeeId,
    activity?: { kind: ActivityKind; eventId: string },
  ): Promise<EconomyCommandResult> {
    const now = this.rules.clock.now(actorId);
    const user = this.options?.currentSession?.();
    if (actorId !== command.playerId || (this.options?.currentActorId && this.getActorId() !== actorId)) {
      throw new Error('Actor does not own submitted command');
    }
    const profile = await this.loadPlayerProfile(actorId);
    const world = await this.loadOfficeWorldState(actorId);
    const reject = (errorCode: string, errorVi: string): EconomyCommandResult => ({
      ok: false,
      errorCode,
      errorVi,
      profile,
      world,
    });
    if (
      actorId.startsWith('guest:') ||
      (this.options?.currentSession && !canRunOfficeCommand(user ?? null, command.type))
    ) {
      return reject('COMMAND_FORBIDDEN', 'Thao tác này yêu cầu quyền của nhân viên.');
    }
    if (!isOfficeCommand(command.type)) return reject('UNKNOWN_COMMAND', 'Lệnh không tồn tại.');
    const access = runtimeCommandPolicies[command.type].local;
    if (
      access === 'unsupported' ||
      (access === 'internal-only' && !activity) ||
      (!activity && !/^[a-zA-Z0-9:._-]{1,128}$/.test(command.idempotencyKey))
    ) {
      return reject('COMMAND_UNAVAILABLE', 'Thao tác này không khả dụng.');
    }
    const commit = this.readCommit();
    const fingerprint = canonicalFingerprint(command.type, activity ?? command.payload);
    const receipts = Object.hasOwn(commit.receipts, actorId) ? commit.receipts[actorId] : {};
    const previous = Object.hasOwn(receipts, command.idempotencyKey) ? receipts[command.idempotencyKey] : undefined;
    if (previous) {
      if (previous.fingerprint !== fingerprint)
        return reject('IDEMPOTENCY_CONFLICT', 'Mã thao tác đã được dùng cho lệnh khác.');
      return {
        ok: true,
        deduplicated: true,
        coinsDelta: previous.coinsDelta,
        meta: previous.meta,
        commandId: command.idempotencyKey,
        revision: commit.revision,
        profile,
        world,
      };
    }

    const context: CommandContext = { actorId, runtime: 'local', authorityId: actorId, now, timeZone: this.timeZone };
    let verified: EconomyCommandEnvelope = command as EconomyCommandEnvelope;
    let evidence: CommandEvidence | null = null;
    let target = '';
    if (command.type === 'COLLECT_HIDDEN_OBJECT' && command.payload && 'hiddenId' in command.payload) {
      target = command.payload.hiddenId;
      evidence = await verifyHiddenObject(context, target, {
        position: async () => this.options?.position?.(actorId) ?? null,
      });
    } else if (command.type === 'SUBMIT_GAME_SCORE' && command.payload && 'sessionId' in command.payload) {
      target = String(command.payload.sessionId);
      evidence = await verifyGame(context, target, { completedGame: (id) => this.games.completedGame(actorId, id) });
      if (evidence?.action === 'SUBMIT_GAME_SCORE') {
        verified = { ...command, payload: { proof: evidence.proof, playerName: user?.displayName ?? actorId } };
      }
    } else if (command.type === 'CLAIM_COMMUNITY_GOAL') {
      target = world.communityGoal.weekKey;
      if (!command.payload || !('weekKey' in command.payload) || command.payload.weekKey === target) {
        evidence = verifyCommunityGoal(context, world);
      }
      verified = { ...command, payload: {} };
    } else if (activity) {
      evidence = verifyActivity(context, activity.kind, activity.eventId);
      target = evidence.target;
    }
    if (
      (access === 'evidence-required' || access === 'internal-only') &&
      (!evidence ||
        !validateEvidence(evidence, { ...context, now: this.rules.clock.now(actorId) }, command.type, target))
    ) {
      return reject('EVIDENCE_REQUIRED', 'Không thể xác minh thao tác này.');
    }
    if (this.options?.currentActorId && this.getActorId() !== actorId)
      return reject('SESSION_CHANGED', 'Phiên đăng nhập đã thay đổi.');
    const businessKey =
      evidence?.businessKey ??
      businessKeyForClaim(
        command.type,
        profile,
        verified.payload && 'collectionId' in verified.payload
          ? verified.payload.collectionId
          : verified.payload && 'questId' in verified.payload
            ? verified.payload.questId
            : verified.payload && 'achievementId' in verified.payload
              ? (verified.payload.achievementId ?? '')
              : '',
      );
    const entitlements = Object.hasOwn(commit.entitlements, actorId) ? commit.entitlements[actorId] : {};
    if (businessKey && Object.hasOwn(entitlements, businessKey)) {
      return reject('ENTITLEMENT_CONSUMED', 'Hoạt động này đã được ghi nhận.');
    }
    const giftOperation =
      isAssetCommand(verified) && user?.id === actorId
        ? await prepareAssetGiftOperation({
            command: verified,
            actor: user,
            profile,
            world,
            now,
            canBuy: canRunOfficeCommand(user, 'PURCHASE_ITEM'),
            findRecipient: async (username) => (await this.options?.findAssetGiftRecipient?.(username)) ?? null,
            findRecipientById: async (id) => (await this.options?.findAssetGiftRecipientById?.(id)) ?? null,
            isActiveTradeParty: async (id) => (await this.options?.isMarketSellerActive?.(id)) ?? false,
            pendingSentCount: async (id) =>
              Object.values(commit.assetGifts ?? {}).filter(
                (gift) => gift.sender.id === id && gift.status === 'pending',
              ).length,
            findGift: async (id) => (Object.hasOwn(commit.assetGifts ?? {}, id) ? commit.assetGifts![id] : null),
            loadProfile: (id) => this.loadPlayerProfile(id),
          })
        : null;
    if (this.options?.currentActorId && this.getActorId() !== actorId)
      return reject('SESSION_CHANGED', 'Phiên đăng nhập đã thay đổi.');
    const marketOperation =
      isMarketCommand(verified) && user?.id === actorId
        ? await prepareMarketOperation({
            command: verified,
            actor: user,
            profile,
            world,
            now,
            canBuy: canRunOfficeCommand(user, 'PURCHASE_ITEM'),
            openCount: async (id) =>
              Object.values(commit.marketListings ?? {}).filter(
                (listing) => listing.sellerId === id && listing.status === 'open',
              ).length,
            findListing: async (id) =>
              Object.hasOwn(commit.marketListings ?? {}, id) ? commit.marketListings![id] : null,
            loadProfile: (id) => this.loadPlayerProfile(id),
            isActiveSeller: async (id) => (await this.options?.isMarketSellerActive?.(id)) ?? false,
          })
        : null;
    if (this.options?.currentActorId && this.getActorId() !== actorId)
      return reject('SESSION_CHANGED', 'Phiên đăng nhập đã thay đổi.');
    if (giftOperation && !giftOperation.ok) return reject('COMMAND_REJECTED', giftOperation.errorVi);
    if (marketOperation && !marketOperation.ok) return reject('COMMAND_REJECTED', marketOperation.errorVi);
    const findOffer = async (id: string) =>
      Object.hasOwn(commit.shopOffers ?? {}, id) ? commit.shopOffers![id] : null;
    const redeemedBy = async (id: string, player: string) => commit.shopOfferUsage?.[JSON.stringify([id, player])] ?? 0;
    const release = await offerGiftRelease(giftOperation?.gift, findOffer, redeemedBy);
    const offerOperation =
      isShopOfferCommand(verified) && user?.id === actorId
        ? await prepareShopOfferOperation({
            command: verified,
            profile,
            world,
            now,
            timeZone: this.timeZone,
            findOffer,
            redeemedBy,
            gifting: {
              sender: { id: user.id, displayName: user.displayName },
              findRecipient: async (name) => (await this.options?.findAssetGiftRecipient?.(name)) ?? null,
              loadProfile: (id) => this.loadPlayerProfile(id),
              pendingSentCount: async (id) =>
                Object.values(commit.assetGifts ?? {}).filter(
                  (gift) => gift.sender.id === id && gift.status === 'pending',
                ).length,
            },
          })
        : null;
    if (this.options?.currentActorId && this.getActorId() !== actorId)
      return reject('SESSION_CHANGED', 'Phiên đăng nhập đã thay đổi.');
    const adminAsset =
      verified.type === 'ADMIN_ASSET_ACTION' && user?.id === actorId
        ? await prepareAssetAdminOperation({
            command: verified as EconomyCommandEnvelope<'ADMIN_ASSET_ACTION'>,
            profile,
            world,
            now,
            findAccount: async (username) => (await this.options?.findAssetGiftRecipient?.(username)) ?? null,
            loadProfile: (id) => this.loadPlayerProfile(id),
          })
        : null;
    if (this.options?.currentActorId && this.getActorId() !== actorId)
      return reject('SESSION_CHANGED', 'Phiên đăng nhập đã thay đổi.');
    if (adminAsset && !adminAsset.ok) return reject('COMMAND_REJECTED', adminAsset.errorVi);
    if (offerOperation && !offerOperation.ok) return reject('COMMAND_REJECTED', offerOperation.errorVi);
    const findSchedule = async (id: string) =>
      Object.hasOwn(commit.giftCampaignSchedules ?? {}, id) ? commit.giftCampaignSchedules![id] : null;
    const campaignContext = {
      sender: { id: actorId, displayName: user?.displayName ?? '' },
      profile,
      world,
      now,
      campaignExists: async (id: string) =>
        Object.values(commit.assetGifts ?? {}).some((gift) => gift.campaignId === id),
      findRecipient: async (username: string) => (await this.options?.findAssetGiftRecipient?.(username)) ?? null,
      loadProfile: (id: string) => this.loadPlayerProfile(id),
    };
    const schedule =
      verified.type === 'MANAGE_GIFT_CAMPAIGN' && user?.id === actorId
        ? await prepareCampaignSchedule({
            ...campaignContext,
            command: verified as EconomyCommandEnvelope<'MANAGE_GIFT_CAMPAIGN'>,
            findSchedule,
            listSchedules: async (owner) => this.campaignSummaries(commit, owner),
          })
        : null;
    if (schedule && !schedule.ok) return reject('COMMAND_REJECTED', schedule.errorVi);
    const campaign =
      verified.type === 'LAUNCH_GIFT_CAMPAIGN' && user?.id === actorId
        ? await prepareGiftCampaign({
            ...campaignContext,
            command: verified as EconomyCommandEnvelope<'LAUNCH_GIFT_CAMPAIGN'>,
            campaignExists: async (id) => Boolean(await findSchedule(id)) || campaignContext.campaignExists(id),
          })
        : null;
    if (this.options?.currentActorId && this.getActorId() !== actorId)
      return reject('SESSION_CHANGED', 'Phiên đăng nhập đã thay đổi.');
    if (campaign && !campaign.ok) return reject('COMMAND_REJECTED', campaign.errorVi);
    const stateOperation = giftOperation ?? marketOperation;
    const peerChange = adminAsset?.peerChange ?? stateOperation?.peerChange;
    const result: EconomyCommandResult = adminAsset
      ? {
          ok: true,
          profile: adminAsset.profile,
          world: adminAsset.world,
          meta: adminAsset.inspection ? { assetInspection: adminAsset.inspection } : undefined,
        }
      : schedule
        ? { ok: true, profile: schedule.profile, world: schedule.world }
        : campaign
          ? { ok: true, profile: campaign.profile, world: campaign.world }
          : offerOperation
            ? {
                ok: true,
                profile: offerOperation.profile,
                world: offerOperation.world,
                coinsDelta: offerOperation.coinsDelta,
              }
            : stateOperation
              ? {
                  ok: true,
                  profile: stateOperation.profile,
                  world: marketOperation?.world ?? world,
                  coinsDelta: stateOperation.coinsDelta,
                }
              : this.rules.applyCommand(profile, world, verified, now, this.timeZone);
    if (!result.ok) return { ...result, errorCode: result.errorCode ?? 'COMMAND_REJECTED' };
    if (result.deduplicated) return result;
    const nextProfile = {
      ...result.profile,
      unlockedAchievements: this.rules.evaluateAchievements(result.profile),
      ...(release
        ? {
            shopOffers: projectShopOffers(
              [...(result.profile.shopOffers ?? []).filter((offer) => offer.id !== release.offer.id), release.offer],
              now,
            ),
          }
        : {}),
    };
    const offerChange = offerOperation ? { ...offerOperation, buyerId: actorId } : release;
    const nextWorld = appendProgressMoments(
      { ...result.world, auditLogs: result.world.auditLogs.slice(-250) },
      profile.unlockedAchievements,
      nextProfile.unlockedAchievements,
      giftOperation,
      now,
    );
    const next = {
      ...commit,
      revision: commit.revision + 1,
      world: nextWorld,
      players: {
        ...commit.players,
        ...(peerChange
          ? {
              [peerChange.after.playerId]: {
                ...peerChange.after,
                assetGifts: undefined,
                marketListings: undefined,
                shopOffers: undefined,
              },
            }
          : {}),
        [actorId]: {
          ...nextProfile,
          assetGifts: undefined,
          marketListings: undefined,
          shopOffers: undefined,
          campaignSchedules: undefined,
        },
      },
      ...(schedule
        ? {
            giftCampaignSchedules: { ...commit.giftCampaignSchedules, [schedule.row.id]: schedule.row },
            ...(schedule.gifts.length
              ? {
                  assetGifts: {
                    ...commit.assetGifts,
                    ...Object.fromEntries(schedule.gifts.map((gift) => [gift.id, gift])),
                  },
                }
              : {}),
          }
        : {}),
      ...(campaign
        ? { assetGifts: { ...commit.assetGifts, ...Object.fromEntries(campaign.gifts.map((gift) => [gift.id, gift])) } }
        : {}),
      ...(offerOperation?.gift
        ? { assetGifts: { ...commit.assetGifts, [offerOperation.gift.id]: offerOperation.gift } }
        : {}),
      ...(giftOperation ? { assetGifts: { ...commit.assetGifts, [giftOperation.gift.id]: giftOperation.gift } } : {}),
      ...(marketOperation
        ? { marketListings: { ...commit.marketListings, [marketOperation.listing.id]: marketOperation.listing } }
        : {}),
      ...(offerChange
        ? {
            shopOffers: { ...commit.shopOffers, [offerChange.offer.id]: offerChange.offer },
            ...(offerChange.quantity
              ? {
                  shopOfferUsage: {
                    ...commit.shopOfferUsage,
                    [JSON.stringify([offerChange.offer.id, offerChange.buyerId])]:
                      (await redeemedBy(offerChange.offer.id, offerChange.buyerId)) + offerChange.quantity,
                  },
                }
              : {}),
          }
        : {}),
      receipts: {
        ...commit.receipts,
        [actorId]: {
          ...receipts,
          [command.idempotencyKey]: {
            fingerprint,
            coinsDelta: result.coinsDelta,
            meta: adminAsset?.inspection ? undefined : result.meta,
          },
        },
      },
      entitlements: businessKey
        ? { ...commit.entitlements, [actorId]: { ...entitlements, [businessKey]: true as const } }
        : commit.entitlements,
    };
    this.writeCommit(next);
    return {
      ...result,
      profile: nextProfile,
      world: nextWorld,
      revision: next.revision,
      commandId: command.idempotencyKey,
    };
  }
}
