import { createEphemeralGuestProfile } from '../../src/app/persistenceDefaults';
import type { Env } from '../env';
import { requireSession } from '../services/auth';
import { ApiError, json, readJson } from '../middleware/http';
import { loadProfile, loadWorld } from '../database/officeRepository';
import { submitCommand, visibleWorld } from '../services/officeCommands';
import { updateSettings } from '../services/worldSettings';
import type { PersistenceEvent } from '../realtime/OfficeRoomDurableObject';
import { resolveOffice } from '../realtime/roomRegistry';

export async function readProfile(request: Request, env: Env): Promise<Response> {
  const { user } = await requireSession(request, env.DB);
  const profile = user.accountType === 'guest' ? createEphemeralGuestProfile(user.id) : await loadProfile(env.DB, user.id);
  return json({ profile });
}

export async function readWorld(request: Request, env: Env): Promise<Response> {
  const { user } = await requireSession(request, env.DB);
  const { world } = await loadWorld(env.DB);
  return json({ world: visibleWorld(world, user) });
}

export async function patchWorld(request: Request, env: Env): Promise<Response> {
  const { user } = await requireSession(request, env.DB);
  return json({ world: await updateSettings(env.DB, user, await readJson(request)) });
}

export async function executeCommand(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const { user } = await requireSession(request, env.DB);
  const { result, before, revision, command, now } = await submitCommand(env.DB, user, await readJson(request));
  if (!result.ok) throw new ApiError(422, 'COMMAND_REJECTED', result.errorVi ?? 'The office command was rejected.');
  if (before && revision !== undefined) {
    const events: PersistenceEvent[] = [];
    const deskIds = new Set([...Object.keys(before.deskLayouts), ...Object.keys(result.world.deskLayouts)]);
    for (const deskId of deskIds) {
      const layout = result.world.deskLayouts[deskId] ?? null;
      if (JSON.stringify(before.deskLayouts[deskId] ?? null) !== JSON.stringify(layout)) {
        events.push({ type: 'DESK_LAYOUT_UPDATED', deskId, layout, revision });
      }
    }
    if (JSON.stringify(before.communityGoal) !== JSON.stringify(result.world.communityGoal)) {
      events.push({ type: 'COMMUNITY_GOAL_UPDATED', goal: result.world.communityGoal, revision });
    }
    const meta = result.meta;
    if (command.type === 'SEND_GIFT' && meta && typeof meta.toPlayerId === 'string' &&
        typeof meta.toPlayerName === 'string' && typeof meta.itemId === 'string' && typeof meta.itemNameVi === 'string') {
      events.push({ type: 'GIFT_RECEIVED', gift: {
        id: crypto.randomUUID(), fromPlayerId: user.id, fromPlayerName: user.displayName,
        toPlayerId: meta.toPlayerId, toPlayerName: meta.toPlayerName, itemId: meta.itemId, itemNameVi: meta.itemNameVi, createdAt: now,
      } });
    }
    const { claimedDeskId, activeBadgeId, equippedPet } = result.profile;
    ctx.waitUntil(resolveOffice(env).publishOfficeChanges(events, user.id, { claimedDeskId, activeBadgeId, equippedPet }, revision)
      .catch(() => { console.error('Unable to publish committed office changes'); }));
  }
  return json({ result: { ...result, world: visibleWorld(result.world, user) }, serverTimestamp: now });
}
