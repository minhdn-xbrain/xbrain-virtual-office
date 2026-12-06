import type { EmployeeId } from '../types/actor';
import type {
  OfficeCommandRequest,
  OfficeSnapshot,
  EconomyCommandResult,
  OfficeWorldPatch,
  OfficeWorldState,
  PlayerProfileState,
} from './officeSave';
import type { GraphicsQuality } from '../types/world';

/**
 * Cloudflare-ready async persistence adapter interface.
 * Persistence is scoped to the supplied actor or the current local player.
 * Office-level state and graphics settings are shared by the local adapter.
 */
export interface PersistencePort {
  readonly mode: 'local-storage' | 'cloudflare-d1' | 'indexed-db';

  loadSnapshot?(actorId: EmployeeId): Promise<OfficeSnapshot>;
  loadPlayerProfile(actorId?: EmployeeId): Promise<PlayerProfileState>;
  loadOfficeWorldState(actorId?: EmployeeId): Promise<OfficeWorldState>;
  saveOfficeWorldState(world: OfficeWorldState, actorId?: EmployeeId): Promise<void>;
  updateOfficeWorldState(actorId: EmployeeId, patch: OfficeWorldPatch): Promise<OfficeWorldState>;
  submitCommand(command: OfficeCommandRequest, actorId?: EmployeeId): Promise<EconomyCommandResult>;

  loadGraphicsQuality(actorId?: EmployeeId): GraphicsQuality;
  saveGraphicsQuality(quality: GraphicsQuality, actorId?: EmployeeId): void;
}
