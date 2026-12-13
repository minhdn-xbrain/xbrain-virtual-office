import { appendProgressMoments } from '../../shared/world/officeMoments';
import {
  businessKeyForClaim,
  canonicalFingerprint,
  validateEvidence,
  verifyActivity,
  verifyCommunityGoal,
  verifyGame,
  verifyHiddenObject,
  type CommandContext,
  type CommandEvidence,
  type EvidenceProvider,
} from '../../shared/office/commandEvidence';
import { privateProfileNoticeWrites } from './privateProfileOutbox';
import { prepareAssetAdminOperation } from '../../shared/office/assetAdminOperation';
import {
  isShopOfferCommand,
  offerGiftRelease,
  prepareShopOfferOperation,
  projectShopOffers,
} from '../../shared/office/shopOfferOperation';
import { findShopOffer, shopOfferRedeemed, shopOfferWrites } from '../database/shopOfferRepository';
import { isMarketCommand, prepareMarketOperation } from '../../shared/office/marketOperation';
import { activeMarketSeller, findMarketListing, marketWrites, openMarketCount } from '../database/marketRepository';
import { prepareCampaignSchedule } from '../../shared/office/giftCampaignScheduleOperation';
import {
  campaignScheduleWrite,
  findCampaignSchedule,
  listCampaignSchedules,
} from '../database/giftCampaignScheduleRepository';
import { prepareGiftCampaign } from '../../shared/office/giftCampaignOperation';
import { isAssetCommand, prepareAssetGiftOperation } from '../../shared/office/assetGiftOperation';
import {
  giftCampaignExists,
  findGiftForViewer,
  findGiftRecipient,
  findGiftRecipientById,
  giftWrites,
  pendingSentGiftCount,
} from '../database/assetGiftRepository';
import { applyOfficeCommand } from '../../shared/office/officeCommands';
import { canRunOfficeCommand, runtimeCommandPolicies } from '../../shared/office/runtimeCommandPolicy';
import type {
  EconomyCommandEnvelope,
  EconomyCommandResult,
  OfficeWorldState,
  PlayerProfileState,
} from '../../src/kernel/ports/officeSave';
import type { ActivityKind } from '../../src/kernel/types/activity';
import type { SessionUser } from '../../src/kernel/types/identity';
import { evaluateUnlockedAchievements } from '../../src/modules/activities/achievements/domain/achievements';
import { normalizeCommunityGoal } from '../../src/modules/activities/quests/domain/communityGoal';
import {
  commandReceiptWrite,
  entitlementWrite,
  isEntitlementConflict,
  isRevisionConflict,
  loadCommandSnapshot,
  loadProfile,
  profileWrites,
  worldWrites,
} from '../database/officeRepository';
import { ApiError } from '../middleware/http';
import { officeWorldNoticeWrites } from './officeWorldOutbox';
import { matchesLegacyFingerprint, type CommandIntent } from './commandIntent';

export function visibleWorld(world: OfficeWorldState, user: SessionUser): OfficeWorldState {
  return user.roles.includes('admin') ? world : { ...world, commerceMetrics: undefined, auditLogs: [] };
}

export interface CommandRuntime {
  user: SessionUser;
  authorityId: string;
  timeZone?: string;
  provider?: EvidenceProvider;
  log?: (event: string, details?: Record<string, unknown>) => void;
}

type Execution = {
  result: EconomyCommandResult;
  officeWorldPending?: boolean;
  privateGiftCommitted?: boolean;
  privateProfilePending?: boolean;
  commandType: EconomyCommandEnvelope['type'];
  now: number;
};

type PreparedCommand = { payload: EconomyCommandEnvelope['payload']; evidence?: CommandEvidence; target?: string };

async function prepareCommand(
  db: D1Database,
  runtime: CommandRuntime,
  intent: CommandIntent,
  context: CommandContext,
  world: OfficeWorldState,
): Promise<PreparedCommand> {
  switch (intent.type) {
    case 'COLLECT_HIDDEN_OBJECT': {
      const target = intent.payload.hiddenId;
      const evidence = runtime.provider && (await verifyHiddenObject(context, target, runtime.provider));
      if (!evidence) break;
      return { payload: intent.payload, evidence, target };
    }
    case 'SUBMIT_GAME_SCORE': {
      const target = intent.payload.sessionId;
      const evidence = runtime.provider && (await verifyGame(context, target, runtime.provider));
      if (evidence?.action !== 'SUBMIT_GAME_SCORE') break;
      return { payload: { proof: evidence.proof, playerName: runtime.user.displayName }, evidence, target };
    }
    case 'CLAIM_COMMUNITY_GOAL': {
      const target = world.communityGoal.weekKey;
      if (intent.payload.weekKey && intent.payload.weekKey !== target) break;
      const evidence = verifyCommunityGoal(context, world);
      if (!evidence) break;
      return { payload: {}, evidence, target };
    }
    case 'CLAIM_DESK':
      return { payload: { ...intent.payload, playerName: runtime.user.displayName } };
    case 'SET_SEASONAL_EVENT':
      return { payload: { ...intent.payload, audit: true } };
    case 'SEND_GIFT': {
      const { itemId, toPlayerId } = intent.payload;
      if (!toPlayerId || toPlayerId === runtime.user.id)
        throw new ApiError(400, 'INVALID_RECIPIENT', 'Select another employee.');
      const name = await db
        .prepare("SELECT display_name FROM employee_accounts WHERE id = ? AND status = 'active'")
        .bind(toPlayerId)
        .first<string>('display_name');
      if (!name) throw new ApiError(400, 'INVALID_RECIPIENT', 'Select an active employee.');
      return { payload: { itemId, toPlayerId, toPlayerName: name } };
    }
    case 'PURCHASE_ITEM':
    case 'PURCHASE_CART':
    case 'SET_WISHLIST_ITEM':
    case 'SET_COLLECTION_SHOWCASE':
    case 'CLAIM_COLLECTION_REWARD':
    case 'CRAFT_ITEM':
    case 'ENHANCE_ASSET':
    case 'RECYCLE_ASSET':
    case 'ADMIN_ASSET_ACTION':
    case 'MANAGE_GIFT_CAMPAIGN':
    case 'LAUNCH_GIFT_CAMPAIGN':
    case 'SAVE_CATALOG_DRAFT':
    case 'PUBLISH_CATALOG_ITEM':
    case 'PUBLISH_SHOP_OFFER':
    case 'CLOSE_SHOP_OFFER':
    case 'SEND_OFFER_GIFT':
    case 'REDEEM_SHOP_OFFER':
    case 'LIST_MARKET_ITEM':
    case 'SET_COMMERCE_POLICY':
    case 'MODERATE_MARKET_LISTING':
    case 'SETTLE_MARKET_ITEM':
    case 'SEND_ASSET_GIFT':
    case 'THANK_ASSET_GIFT':
    case 'SETTLE_ASSET_GIFT':
    case 'SET_ASSET_GIFT_PREFERENCE':
    case 'EQUIP_ITEM':
    case 'SET_ITEM_PROTECTION':
    case 'SET_INVENTORY_QUICKBAR':
    case 'SET_INVENTORY_FAVORITE':
    case 'SET_AVATAR_COSMETIC':
    case 'MANAGE_AVATAR_LOADOUT':
    case 'MANAGE_DESK_PRESET':
    case 'RELEASE_DESK':
    case 'SET_DESK_SHOWCASE':
    case 'VOTE_DESK_SHOWCASE':
    case 'SAVE_DESK_LAYOUT':
    case 'EQUIP_PET':
    case 'CLAIM_QUEST':
    case 'CLAIM_ACHIEVEMENT':
    case 'EQUIP_BADGE':
      return { payload: intent.payload };
    default:
      intent satisfies never;
  }
  runtime.log?.('evidence_rejected');
  throw new ApiError(422, 'EVIDENCE_REQUIRED', 'The office could not verify this interaction.');
}

async function execute(
  db: D1Database,
  runtime: CommandRuntime,
  request: Pick<EconomyCommandEnvelope, 'type' | 'idempotencyKey'>,
  fingerprint: string,
  prepare: (context: CommandContext, world: OfficeWorldState) => Promise<PreparedCommand>,
  matchesLegacy?: (stored: string) => boolean,
): Promise<Execution> {
  const { user, log, timeZone } = runtime;
  const { type, idempotencyKey } = request;
  if (!canRunOfficeCommand(user, type))
    throw new ApiError(403, 'COMMAND_FORBIDDEN', 'This action requires employee permissions.');
  for (let attempt = 0; attempt < 5; attempt++) {
    const now = Date.now();
    const snapshot = await loadCommandSnapshot(db, user.id, idempotencyKey, now, timeZone);
    const world = {
      ...snapshot.world,
      communityGoal: normalizeCommunityGoal(snapshot.world.communityGoal, now, timeZone),
    };
    if (snapshot.recorded) {
      const { fingerprint: saved, receipt, version } = snapshot.recorded;
      if (!(version === 2 ? saved === fingerprint : matchesLegacy?.(saved))) {
        log?.('idempotency_conflict');
        throw new ApiError(409, 'IDEMPOTENCY_CONFLICT', 'This key was already used for a different command.');
      }
      log?.('command_deduplicated');
      return {
        commandType: type,
        now,
        result: {
          ok: true,
          ...receipt,
          deduplicated: true,
          commandId: idempotencyKey,
          profile: snapshot.profile,
          world,
          revision: snapshot.revision,
        },
      };
    }
    const context: CommandContext = {
      actorId: user.id,
      runtime: 'cloudflare',
      authorityId: runtime.authorityId,
      now,
      timeZone,
    };
    const { payload, evidence, target } = await prepare(context, world);
    const commitTime = Date.now();
    const access = runtimeCommandPolicies[type].cloudflare;
    if (access === 'evidence-required' || access === 'internal-only') {
      if (!evidence || !target) {
        log?.('evidence_missing');
        throw new ApiError(422, 'EVIDENCE_REQUIRED', 'The office could not verify this interaction.');
      }
      if (!validateEvidence(evidence, { ...context, now: commitTime }, type, target)) {
        log?.('evidence_expired');
        continue;
      }
    }
    if (evidence) log?.('evidence_verified');
    if (
      type === 'RELEASE_DESK' &&
      payload &&
      'deskId' in payload &&
      payload.deskId &&
      payload.deskId !== snapshot.profile.claimedDeskId
    ) {
      throw new ApiError(422, 'COMMAND_REJECTED', 'You can release only the desk assigned to you.');
    }
    const businessKey =
      evidence?.businessKey ??
      businessKeyForClaim(
        type,
        snapshot.profile,
        payload && 'collectionId' in payload
          ? payload.collectionId
          : payload && 'questId' in payload
            ? payload.questId
            : payload && 'achievementId' in payload
              ? (payload.achievementId ?? '')
              : '',
      );
    const command: EconomyCommandEnvelope = {
      type,
      payload,
      playerId: user.id,
      idempotencyKey: `command:${idempotencyKey}`,
      clientTimestamp: now,
    };
    const giftOperation = isAssetCommand(command)
      ? await prepareAssetGiftOperation({
          command,
          actor: user,
          profile: snapshot.profile,
          world,
          now,
          canBuy: canRunOfficeCommand(user, 'PURCHASE_ITEM'),
          findRecipient: (username) => findGiftRecipient(db, username),
          findRecipientById: (id) => findGiftRecipientById(db, id),
          isActiveTradeParty: (id) => activeMarketSeller(db, id),
          pendingSentCount: (id) => pendingSentGiftCount(db, id),
          findGift: (id, viewer) => findGiftForViewer(db, id, viewer),
          loadProfile: (id) => loadProfile(db, id, now, timeZone),
        })
      : null;
    const marketOperation = isMarketCommand(command)
      ? await prepareMarketOperation({
          command,
          actor: user,
          profile: snapshot.profile,
          world,
          now,
          canBuy: canRunOfficeCommand(user, 'PURCHASE_ITEM'),
          openCount: (id) => openMarketCount(db, id),
          findListing: (id) => findMarketListing(db, id),
          loadProfile: (id) => loadProfile(db, id, now, timeZone),
          isActiveSeller: (id) => activeMarketSeller(db, id),
        })
      : null;
    const offerOperation = isShopOfferCommand(command)
      ? await prepareShopOfferOperation({
          command,
          profile: snapshot.profile,
          world,
          now,
          timeZone,
          findOffer: (id) => findShopOffer(db, id),
          redeemedBy: (id, actor) => shopOfferRedeemed(db, id, actor),
          gifting: {
            sender: { id: user.id, displayName: user.displayName },
            findRecipient: (name) => findGiftRecipient(db, name),
            loadProfile: (id) => loadProfile(db, id, now, timeZone),
            pendingSentCount: (id) => pendingSentGiftCount(db, id),
          },
        })
      : null;
    const adminAsset =
      command.type === 'ADMIN_ASSET_ACTION'
        ? await prepareAssetAdminOperation({
            command: command as EconomyCommandEnvelope<'ADMIN_ASSET_ACTION'>,
            profile: snapshot.profile,
            world,
            now,
            findAccount: (username) => findGiftRecipient(db, username),
            loadProfile: (id) => loadProfile(db, id, now, timeZone),
          })
        : null;
    if (adminAsset && !adminAsset.ok) throw new ApiError(422, 'COMMAND_REJECTED', adminAsset.errorVi);
    if (offerOperation && !offerOperation.ok) throw new ApiError(422, 'COMMAND_REJECTED', offerOperation.errorVi);
    if (giftOperation && !giftOperation.ok) throw new ApiError(422, 'COMMAND_REJECTED', giftOperation.errorVi);
    if (marketOperation && !marketOperation.ok) throw new ApiError(422, 'COMMAND_REJECTED', marketOperation.errorVi);
    const campaignContext = {
      sender: { id: user.id, displayName: user.displayName },
      profile: snapshot.profile,
      world,
      now,
      campaignExists: (id: string) => giftCampaignExists(db, id),
      findRecipient: (name: string) => findGiftRecipient(db, name),
      loadProfile: (id: string) => loadProfile(db, id, now, timeZone),
    };
    const schedule =
      command.type === 'MANAGE_GIFT_CAMPAIGN'
        ? await prepareCampaignSchedule({
            ...campaignContext,
            command: command as EconomyCommandEnvelope<'MANAGE_GIFT_CAMPAIGN'>,
            findSchedule: (id) => findCampaignSchedule(db, id),
            listSchedules: (id) => listCampaignSchedules(db, id),
          })
        : null;
    if (schedule && !schedule.ok) throw new ApiError(422, 'COMMAND_REJECTED', schedule.errorVi);
    const campaign =
      command.type === 'LAUNCH_GIFT_CAMPAIGN'
        ? await prepareGiftCampaign({
            ...campaignContext,
            command: command as EconomyCommandEnvelope<'LAUNCH_GIFT_CAMPAIGN'>,
            campaignExists: async (id) =>
              Boolean(await findCampaignSchedule(db, id)) || campaignContext.campaignExists(id),
          })
        : null;
    if (campaign && !campaign.ok) throw new ApiError(422, 'COMMAND_REJECTED', campaign.errorVi);
    const release = await offerGiftRelease(
      giftOperation?.gift,
      (id) => findShopOffer(db, id),
      (id, buyer) => shopOfferRedeemed(db, id, buyer),
    );
    const stateOperation = giftOperation ?? marketOperation;
    const peerChange = adminAsset?.peerChange ?? stateOperation?.peerChange;
    const noticeRecipients = schedule
      ? [user.id, ...schedule.gifts.map((gift) => gift.recipient.id)]
      : campaign
        ? campaign.gifts.map((gift) => gift.recipient.id)
        : adminAsset?.peerChange
          ? [adminAsset.peerChange.after.playerId]
          : offerOperation?.gift
            ? [offerOperation.gift.recipient.id]
            : giftOperation
              ? [giftOperation.gift.sender.id, giftOperation.gift.recipient.id]
              : marketOperation
                ? [user.id, marketOperation.listing.sellerId]
                : [];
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
              : applyOfficeCommand(structuredClone(snapshot.profile), structuredClone(world), command, now, timeZone);
    if (!result.ok) return { result, commandType: type, now };
    const visuals = (profile: PlayerProfileState) =>
      JSON.stringify([profile.claimedDeskId, profile.activeBadgeId, profile.equippedPet, profile.avatarCosmetics]);
    if (visuals(result.profile) !== visuals(snapshot.profile)) noticeRecipients.push(user.id);
    result.profile.unlockedAchievements = evaluateUnlockedAchievements(result.profile);
    result.world = appendProgressMoments(
      result.world,
      snapshot.profile.unlockedAchievements,
      result.profile.unlockedAchievements,
      giftOperation,
      now,
    );
    if (release)
      result.profile.shopOffers = projectShopOffers(
        [...(result.profile.shopOffers ?? []).filter((offer) => offer.id !== release.offer.id), release.offer],
        now,
      );
    const worldNotices = officeWorldNoticeWrites(db, snapshot.world, result.world, snapshot.revision + 1);
    try {
      await db.batch([
        ...worldWrites(db, snapshot.revision, snapshot.world, result.world, now),
        ...worldNotices,
        commandReceiptWrite(
          db,
          user.id,
          idempotencyKey,
          fingerprint,
          now,
          adminAsset?.inspection ? { ...result, meta: undefined } : result,
        ),
        ...(businessKey ? [entitlementWrite(db, user.id, businessKey, idempotencyKey, now)] : []),
        ...profileWrites(db, snapshot.profile, result.profile, now),
        ...(peerChange ? profileWrites(db, peerChange.before, peerChange.after, now) : []),
        ...(schedule
          ? [
              campaignScheduleWrite(db, schedule.previous, schedule.row),
              ...schedule.gifts.flatMap((gift) => giftWrites(db, null, gift)),
            ]
          : []),
        ...(campaign ? campaign.gifts.flatMap((gift) => giftWrites(db, null, gift)) : []),
        ...(giftOperation ? giftWrites(db, giftOperation.beforeGift, giftOperation.gift) : []),
        ...(marketOperation ? marketWrites(db, marketOperation.beforeListing, marketOperation.listing) : []),
        ...(offerOperation
          ? shopOfferWrites(db, user.id, offerOperation.before, offerOperation.offer, offerOperation.quantity)
          : []),
        ...(offerOperation?.gift ? giftWrites(db, null, offerOperation.gift) : []),
        ...(release ? shopOfferWrites(db, release.buyerId, release.before, release.offer, release.quantity) : []),
        ...privateProfileNoticeWrites(db, noticeRecipients, snapshot.revision + 1, now),
      ]);
      log?.('command_committed', { revision: snapshot.revision + 1, coinsDelta: result.coinsDelta ?? 0 });
      return {
        result: { ...result, commandId: idempotencyKey, revision: snapshot.revision + 1 },
        officeWorldPending: worldNotices.length > 0,
        privateGiftCommitted: type === 'SEND_GIFT',
        privateProfilePending: noticeRecipients.length > 0,
        commandType: type,
        now,
      };
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('ASSET_GIFT_INACTIVE_ACCOUNT') ||
          error.message.includes('ASSET_TRADE_INACTIVE_ACCOUNT'))
      ) {
        throw new ApiError(409, 'COMMAND_REJECTED', 'Một tài khoản quà tặng không còn hoạt động.');
      }
      if (error instanceof Error && error.message.includes('MARKET_INACTIVE_SELLER')) {
        throw new ApiError(409, 'COMMAND_REJECTED', 'Người bán không còn hoạt động.');
      }
      if (isEntitlementConflict(error)) {
        log?.('entitlement_consumed');
        throw new ApiError(409, 'ENTITLEMENT_CONSUMED', 'This activity has already been recorded.');
      }
      if (!isRevisionConflict(error)) throw error;
      log?.('revision_conflict', { attempt: attempt + 1 });
    }
  }
  throw new ApiError(409, 'WRITE_CONFLICT', 'Office state changed. Please retry the command.');
}

export function submitCommand(db: D1Database, runtime: CommandRuntime, intent: CommandIntent): Promise<Execution> {
  return execute(
    db,
    runtime,
    intent,
    canonicalFingerprint(intent.type, intent.payload),
    (context, world) => prepareCommand(db, runtime, intent, context, world),
    (stored) => matchesLegacyFingerprint(intent, stored),
  );
}

export function recordVerifiedActivity(db: D1Database, runtime: CommandRuntime, kind: ActivityKind, eventId: string) {
  const type = 'RECORD_ACTIVITY_EVENT';
  const idempotencyKey = `@activity:${kind}:${eventId}`;
  return execute(
    db,
    runtime,
    { type, idempotencyKey },
    canonicalFingerprint(type, { kind, eventId }),
    async (context) => {
      const evidence = verifyActivity(context, kind, eventId);
      return { payload: { kind }, evidence, target: evidence.target };
    },
  );
}
