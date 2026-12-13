import { DEFAULT_OFFICE_TIME_ZONE } from '../../src/kernel/types/dateKeys';
import { normalizeCommunityGoal } from '../../src/modules/activities/quests/domain/communityGoal';
import { createEphemeralGuestProfile } from '../../shared/world/persistenceDefaults';
import type { Env } from '../env';
import { requireSession } from '../services/auth';
import { ApiError, json, readJson } from '../middleware/http';
import { hasPermission } from '../../src/modules/identity/domain/permissionPolicy';
import { listCampaignSchedules } from '../database/giftCampaignScheduleRepository';
import { loadCommerceMetrics } from '../database/commerceMetricsRepository';
import { loadPublicShowcases } from '../database/showcaseRepository';
import { loadOfficeSnapshot, loadProfile, loadWorld } from '../database/officeRepository';
import { flushOfficeWorldOutbox } from '../services/officeWorldOutbox';
import { flushPrivateProfileOutbox } from '../services/privateProfileOutbox';
import { submitCommand, visibleWorld } from '../services/officeCommands';
import { updateSettings } from '../services/worldSettings';
import { resolveOffice } from '../realtime/roomRegistry';
import { CloudflareGameSessions } from '../services/minigames';
import { parseCommandIntent } from '../services/commandIntent';
import { ZodError } from 'zod';
import { automaticCampaignDeliveryEnabled } from '../services/campaignDelivery';

export async function readProfile(request: Request, env: Env): Promise<Response> {
  const { user } = await requireSession(request, env.DB);
  const profile =
    user.accountType === 'guest'
      ? createEphemeralGuestProfile(user.id)
      : await loadProfile(env.DB, user.id, Date.now(), env.OFFICE_BUSINESS_TIME_ZONE);
  return json({ profile });
}

export async function readWorld(request: Request, env: Env): Promise<Response> {
  const { user } = await requireSession(request, env.DB);
  const { world } = await loadWorld(env.DB, env.OFFICE_BUSINESS_TIME_ZONE);
  return json({ world: visibleWorld(world, user) });
}

export async function patchWorld(request: Request, env: Env): Promise<Response> {
  const { user } = await requireSession(request, env.DB);
  const { world, announcementRevision } = await updateSettings(
    env.DB,
    user,
    await readJson(request),
    env.OFFICE_BUSINESS_TIME_ZONE,
  );
  if (!world.guestAccessEnabled) {
    await resolveOffice(env)
      .revokeRoomGuestsIfDisabled()
      .catch((error) => console.error('Unable to close guest room connections immediately', error));
  }
  if (announcementRevision !== undefined) {
    try {
      await resolveOffice(env).publishAnnouncementUpdate(announcementRevision);
    } catch (error) {
      console.error('Unable to publish committed office announcement', error);
      throw new ApiError(503, 'ANNOUNCEMENT_SYNC_UNAVAILABLE', 'Please retry to notify connected office users.');
    }
  }
  return json({ world });
}

export async function readSnapshot(request: Request, env: Env): Promise<Response> {
  const { user } = await requireSession(request, env.DB);
  const serverTimestamp = Date.now();
  const timeZone = env.OFFICE_BUSINESS_TIME_ZONE ?? DEFAULT_OFFICE_TIME_ZONE;
  const snapshot =
    user.accountType === 'guest'
      ? {
          ...(await loadWorld(env.DB, timeZone, serverTimestamp)),
          profile: createEphemeralGuestProfile(user.id, serverTimestamp, timeZone),
        }
      : await loadOfficeSnapshot(env.DB, user.id, serverTimestamp, timeZone);
  const commerceMetrics = hasPermission(user, 'admin.economy.manage')
    ? await loadCommerceMetrics(env.DB, serverTimestamp)
    : undefined;
  const world = {
    ...snapshot.world,
    commerceMetrics,
    publicShowcases: user.accountType === 'employee' ? await loadPublicShowcases(env.DB) : [],
    communityGoal: normalizeCommunityGoal(snapshot.world.communityGoal, serverTimestamp, timeZone),
  };
  const profile = hasPermission(user, 'admin.gift.campaign')
    ? {
        ...snapshot.profile,
        campaignSchedules: await listCampaignSchedules(env.DB, user.id),
        campaignAutomaticDelivery: automaticCampaignDeliveryEnabled(env),
      }
    : snapshot.profile;
  return json({ profile, world: visibleWorld(world, user), revision: snapshot.revision, serverTimestamp, timeZone });
}

export async function executeCommand(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const auth = await requireSession(request, env.DB);
  const { user } = auth;
  const timeZone = env.OFFICE_BUSINESS_TIME_ZONE ?? DEFAULT_OFFICE_TIME_ZONE;
  const requestId = crypto.randomUUID();
  const body = await readJson(request);
  let commandId: string | undefined;
  let commandType: string | undefined;
  let interactionId: string | undefined;
  const log = (event: string, fields?: Record<string, unknown>) =>
    console.log(
      JSON.stringify({
        event,
        runtime: 'cloudflare',
        requestId,
        commandId,
        commandType,
        interactionId,
        version: env.CF_VERSION_METADATA?.id,
        gitCommit: env.CF_VERSION_METADATA?.tag,
        ...fields,
      }),
    );
  const execution = await (async () => {
    try {
      const intent = parseCommandIntent(body, user.id);
      ({ idempotencyKey: commandId, type: commandType, interactionId } = intent);
      const games = new CloudflareGameSessions(env.DB, auth);
      const outcome = await submitCommand(
        env.DB,
        {
          user,
          authorityId: auth.tokenHash,
          timeZone,
          log,
          provider: {
            position: async () => {
              const room = resolveOffice(env);
              const pose = await room.readInteractionPose(user.id, auth.tokenHash);
              if (!pose?.isMoving || pose.sittingChairId) return pose;
              await new Promise((resolve) => setTimeout(resolve, pose.settleInMs));
              return room.readInteractionPose(user.id, auth.tokenHash);
            },
            completedGame: (id) => games.completedGame(id),
          },
        },
        intent,
      );
      if (!outcome.result.ok) {
        const code = outcome.result.errorCode;
        const conflict = code === 'DESK_LAYOUT_CONFLICT' || code === 'SHOP_PRICE_CHANGED';
        throw new ApiError(
          conflict ? 409 : 422,
          conflict ? code : 'COMMAND_REJECTED',
          outcome.result.errorVi ?? 'The office command was rejected.',
        );
      }
      return outcome;
    } catch (error) {
      log('command_rejected', {
        code: error instanceof ApiError ? error.code : error instanceof ZodError ? 'INVALID_REQUEST' : 'INTERNAL_ERROR',
      });
      throw error;
    }
  })();
  const { result, now } = execution;
  const room = resolveOffice(env);
  if (execution.privateProfilePending || result.deduplicated) {
    ctx.waitUntil(
      flushPrivateProfileOutbox(env.DB, (id, version) => room.invalidatePrivateProfile(id, version)).catch((error) =>
        console.error('Unable to drain private profile outbox', error),
      ),
    );
  }
  const revision = result.revision;
  if (revision !== undefined && (execution.officeWorldPending || result.deduplicated)) {
    ctx.waitUntil(
      flushOfficeWorldOutbox(
        env.DB,
        (events) => room.publishCommittedWorldEvents(events),
        result.deduplicated ? undefined : revision,
      ).catch((error) => console.error('Unable to drain office world outbox', error)),
    );
  }
  const meta = result.meta;
  if (
    execution.privateGiftCommitted &&
    meta &&
    typeof meta.toPlayerId === 'string' &&
    typeof meta.toPlayerName === 'string' &&
    typeof meta.itemId === 'string' &&
    typeof meta.itemNameVi === 'string'
  ) {
    const giftKey = new TextEncoder().encode(JSON.stringify([user.id, result.commandId]));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', giftKey));
    const giftId = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
    ctx.waitUntil(
      room
        .publishGiftReceived({
          id: giftId,
          fromPlayerId: user.id,
          fromPlayerName: user.displayName,
          toPlayerId: meta.toPlayerId,
          toPlayerName: meta.toPlayerName,
          itemId: meta.itemId,
          itemNameVi: meta.itemNameVi,
          createdAt: now,
        })
        .catch(() => console.error('Unable to publish committed gift notification')),
    );
  }
  return json({ result: { ...result, world: visibleWorld(result.world, user) }, serverTimestamp: now, timeZone });
}
