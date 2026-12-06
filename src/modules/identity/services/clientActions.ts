import type { EmployeeId } from '../../../kernel/types/actor';
import type { SeasonalEventId } from '../../../kernel/types/activity';
import type { EconomyCommandEnvelope, OfficeWorldPatch } from '../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../kernel/contracts/OfficeClientPort';

async function saveSettings(client: OfficeClientPort, actorId: EmployeeId, patch: OfficeWorldPatch, success: string) {
  try {
    await client.updateWorld(actorId, patch);
  } catch (error) {
    client.notify(actorId, error instanceof Error ? error.message : 'Không thể lưu cấu hình văn phòng.', 'warning');
    return false;
  }
  client.notify(actorId, success, 'success');
  return true;
}

export function createOfficeAdminActions(resolveClient: () => OfficeClientPort) {
  return {
    updateOfficeConfiguration: async (guestAccessEnabled: boolean, requestedActorId?: EmployeeId) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;
      if (!client.identity.hasPermission(actorId, 'admin.office.configure')) {
        const errorVi = client.permissionDeniedReason('admin.office.configure');
        client.notify(actorId, errorVi, 'warning');
        return false;
      }
      const now = client.clock.now(actorId);
      return saveSettings(
        client,
        actorId,
        {
          guestAccessEnabled,
          auditEntry: {
            id: `audit-${now}-${Math.random().toString(36).slice(2, 8)}`,
            timestamp: now,
            actorId,
            action: 'admin.office.configure',
            detail: `Cập nhật quyền truy cập Khách: ${guestAccessEnabled ? 'bật' : 'tắt'}`,
          },
        },
        'Đã lưu cấu hình văn phòng.',
      );
    },

    broadcastAnnouncement: async (message: string, requestedActorId?: EmployeeId) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;
      if (!client.identity.hasPermission(actorId, 'admin.announcement.broadcast')) {
        const errorVi = client.permissionDeniedReason('admin.announcement.broadcast');
        client.notify(actorId, errorVi, 'warning');
        return false;
      }
      const cleanMessage = message.trim().slice(0, 500);
      if (!cleanMessage) {
        client.notify(actorId, 'Vui lòng nhập nội dung thông báo.', 'warning');
        return false;
      }
      const now = client.clock.now(actorId);
      return saveSettings(
        client,
        actorId,
        {
          announcementMessage: cleanMessage,
          auditEntry: {
            id: `audit-${now}-${Math.random().toString(36).slice(2, 8)}`,
            timestamp: now,
            actorId,
            action: 'admin.announcement.broadcast',
            detail: cleanMessage,
          },
        },
        'Thông báo đã được phát tới toàn văn phòng.',
      );
    },

    setSeasonalEvent: async (eventId: SeasonalEventId, requestedActorId?: EmployeeId) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;
      if (!client.identity.hasPermission(actorId, 'admin.event.trigger')) {
        const errorVi = client.permissionDeniedReason('admin.event.trigger');
        client.notify(actorId, errorVi, 'warning');
        return { ok: false, errorVi, profile: client.profile(actorId), world: client.world(actorId) };
      }
      const cmd: EconomyCommandEnvelope<'SET_SEASONAL_EVENT'> = {
        idempotencyKey: client.makeCommandKey(`season-${eventId}`, actorId),
        playerId: actorId,
        clientTimestamp: client.clock.now(actorId),
        type: 'SET_SEASONAL_EVENT',
        payload: { eventId, audit: true },
      };
      const res = await client.submit(cmd, actorId);
      if (res.ok) {
        client.play(actorId, 'playWave');
        client.notify(actorId, 'Đã thay đổi không khí sự kiện văn phòng!', 'success');
      }
      return res;
    },
  };
}
