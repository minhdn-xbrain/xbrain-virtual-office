import type {
  EconomyCommandEnvelope,
  EconomyCommandResult,
  GraphicsQuality,
  OfficeWorldState,
  PlayerProfileState,
} from '../types/v2';

/**
 * Cloudflare-ready async persistence adapter interface.
 * Local demo uses LocalPersistenceAdapter (versioned localStorage).
 * Online multiplayer swaps ONLY this implementation for a Cloudflare Worker + D1 adapter
 * with zero UI, 3D scene, or game engine changes.
 */
export interface EconomyPersistenceAdapter {
  readonly mode: 'local-storage' | 'cloudflare-d1';

  loadPlayerProfile(playerId: string): Promise<PlayerProfileState>;
  loadOfficeWorldState(): Promise<OfficeWorldState>;
  saveOfficeWorldState(world: OfficeWorldState): Promise<void>;
  submitCommand<P = unknown>(command: EconomyCommandEnvelope<EconomyCommandEnvelope['type'], P>): Promise<EconomyCommandResult>;

  loadGraphicsQuality(): GraphicsQuality;
  saveGraphicsQuality(quality: GraphicsQuality): void;
}
