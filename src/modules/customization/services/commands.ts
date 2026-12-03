import type { OfficeCommandHandlers } from '../../../kernel/contracts/OfficeTransaction';
import { claimDeskInWorld, releaseDeskInWorld, updateDeskSlotsInWorld, isItemDeskPlaceable } from '../domain/deskSystem';

export const customizationCommands = {
  CLAIM_DESK: (tx, command, now) => {
    let { profile, world } = tx;
    const { deskId, playerName } = command.payload;
    const claim = claimDeskInWorld(
      world.deskLayouts,
      tx.desks,
      command.playerId,
      playerName,
      deskId,
      now,
    );
    if (!claim.ok || !claim.claimedDeskId) {
      return { ok: false, errorVi: claim.errorVi, profile, world };
    }
    world = {
      ...world,
      deskLayouts: claim.deskLayouts,
      deskOwners: tx.deskOwners(claim.deskLayouts),
      auditLogs: [
        ...world.auditLogs,
        tx.createAuditEntry(command.playerId, 'desk.claim', `Nhận bàn ${deskId} (${playerName})`, now),
      ].slice(-250),
    };
    profile = {
      ...profile,
      claimedDeskId: claim.claimedDeskId,
      processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
    };
    tx.publish('customization.deskClaimed', { actorId: command.playerId, occurredAt: now, deskId });
    return { ok: true, coinsDelta: 0, profile, world };
  },

  RELEASE_DESK: (tx, command, now) => {
    let { profile, world } = tx;
    const { deskId } = command.payload ?? {};
    const rel = releaseDeskInWorld(world.deskLayouts, command.playerId, deskId);
    world = {
      ...world,
      deskLayouts: rel.deskLayouts,
      deskOwners: tx.deskOwners(rel.deskLayouts),
    };
    profile = {
      ...profile,
      claimedDeskId: null,
      processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
    };
    return { ok: true, coinsDelta: 0, profile, world };
  },

  SAVE_DESK_LAYOUT: (tx, command, now) => {
    let { profile, world } = tx;
    const { deskId, slots } = command.payload;
    const ownedSet = new Set(profile.inventory.filter((i) => i.quantity > 0).map((i) => i.itemId));
    const res = updateDeskSlotsInWorld(
      world.deskLayouts,
      command.playerId,
      deskId,
      slots,
      ownedSet,
      now,
      (itemId) => isItemDeskPlaceable(tx.inventory.getCatalogItem(command.playerId, itemId)),
    );
    if (!res.ok) {
      return { ok: false, errorVi: res.errorVi, profile, world };
    }
    world = {
      ...world,
      deskLayouts: res.deskLayouts,
    };
    profile = {
      ...profile,
      processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
    };
    tx.publish('customization.deskUpdated', { actorId: command.playerId, occurredAt: now, deskId, placedCount: res.placedCount });
    return { ok: true, coinsDelta: 0, profile, world };
  },
} satisfies OfficeCommandHandlers<'CLAIM_DESK' | 'RELEASE_DESK' | 'SAVE_DESK_LAYOUT'>;
