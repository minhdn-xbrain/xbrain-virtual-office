import type { OfficeCommandHandlers } from '../../../../kernel/contracts/OfficeTransaction';

export const seasonalCommands = {
  SET_SEASONAL_EVENT: (tx, command, now) => {
    let { profile, world } = tx;
    const { eventId, audit } = command.payload;
    world = {
      ...world,
      activeSeasonalEvent: eventId,
    };
    if (audit) {
      world.auditLogs = [
        ...world.auditLogs,
        tx.createAuditEntry(command.playerId, 'admin.event.trigger', `Sự kiện được chuyển thành ${eventId}`, now),
      ].slice(-250);
    }
    profile = {
      ...profile,
      processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
    };
    return { ok: true, coinsDelta: 0, profile, world };
  },
} satisfies OfficeCommandHandlers<'SET_SEASONAL_EVENT'>;
