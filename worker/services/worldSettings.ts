import { z } from 'zod';
import type { OfficeWorldState } from '../../src/kernel/ports/officeSave';
import type { SessionUser } from '../../src/kernel/types/identity';
import { isRevisionConflict, loadWorld, worldWrites } from '../database/officeRepository';
import { ApiError } from '../middleware/http';
import { requireAdmin } from './auth';

const configuration = z
  .object({
    guestAccessEnabled: z.boolean().optional(),
    announcementMessage: z.string().trim().max(500).optional(),
  })
  .refine((settings) => settings.guestAccessEnabled !== undefined || settings.announcementMessage !== undefined);

export async function updateSettings(
  db: D1Database,
  user: SessionUser,
  input: unknown,
  timeZone?: string,
): Promise<OfficeWorldState> {
  requireAdmin(user);
  const settings = configuration.parse(input);
  for (let attempt = 0; attempt < 4; attempt++) {
    const now = Date.now();
    const { world, revision } = await loadWorld(db, timeZone, now);
    const updates = {
      guestAccessEnabled: settings.guestAccessEnabled ?? world.guestAccessEnabled,
      announcementMessage: settings.announcementMessage ?? world.announcementMessage,
    };
    const auditLogs = [...world.auditLogs];
    if (updates.guestAccessEnabled !== world.guestAccessEnabled) {
      auditLogs.push({
        id: crypto.randomUUID(),
        timestamp: now,
        actorId: user.id,
        action: 'admin.office.configure',
        detail: updates.guestAccessEnabled ? 'Guest access enabled' : 'Guest access disabled',
      });
    }
    if (updates.announcementMessage !== world.announcementMessage) {
      auditLogs.push({
        id: crypto.randomUUID(),
        timestamp: now,
        actorId: user.id,
        action: 'admin.announcement.broadcast',
        detail: updates.announcementMessage,
      });
    }
    if (auditLogs.length === world.auditLogs.length) return world;
    const next = { ...world, ...updates, auditLogs: auditLogs.slice(-250) };
    try {
      await db.batch(worldWrites(db, revision, world, next, now));
      return next;
    } catch (error) {
      if (!isRevisionConflict(error)) throw error;
    }
  }
  throw new ApiError(409, 'WRITE_CONFLICT', 'Office state changed. Please retry the update.');
}
