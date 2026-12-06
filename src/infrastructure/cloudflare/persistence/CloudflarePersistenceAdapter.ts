import type { GameSessionPort } from '../../../kernel/ports/GameSessionPort';
import type { MiniGameId } from '../../../kernel/types/activity';
import type { GameInput, GameSessionView } from '../../../kernel/types/gameSession';
import type { PersistencePort } from '../../../kernel/ports/PersistencePort';
import {
  SCHEMA_VERSION,
  type OfficeCommandRequest,
  type OfficeWorldPatch,
  type OfficeWorldState,
} from '../../../kernel/ports/officeSave';
import type { GraphicsQuality } from '../../../kernel/types/world';
import { DEFAULT_GRAPHICS_QUALITY, isValidGraphicsQuality } from '../../../world/engine/graphicsSettings';
import { CLOUDFLARE_REST_ENDPOINTS as api } from '../../persistence/CloudflareAdapterContract';
import { isOfficeWorld, isPlayerProfile } from '../../persistence/officeSaveValidation';
import {
  isRecord,
  GRAPHICS_STORAGE_KEY,
  readSchemaRecord,
  withBrandStorageKeys,
} from '../../persistence/storageSchema';
import { cloudApi, CloudflareApiError, invalidResponse } from '../api';

export class CloudflarePersistenceAdapter implements PersistencePort, GameSessionPort {
  readonly mode = 'cloudflare-d1';
  private graphics = DEFAULT_GRAPHICS_QUALITY;

  async loadSnapshot(actorId: string) {
    const { profile, world, revision, serverTimestamp, timeZone } = await cloudApi(api.snapshot);
    if (
      !isPlayerProfile(profile, actorId) ||
      !isOfficeWorld(world) ||
      typeof revision !== 'number' ||
      typeof serverTimestamp !== 'number' ||
      typeof timeZone !== 'string'
    )
      throw invalidResponse();
    return { profile, world, revision, serverTimestamp, timeZone };
  }

  async startGame(_actorId: string, gameId: MiniGameId, key: string) {
    const { game } = await cloudApi(api.startGame, 'POST', { gameId, key });
    return this.readGame(game);
  }

  async playGame(_actorId: string, id: string, sequence: number, input: GameInput) {
    const { game } = await cloudApi(api.playGame, 'POST', { id, sequence, input });
    return this.readGame(game);
  }

  private readGame(game: unknown): GameSessionView {
    if (
      !isRecord(game) ||
      typeof game.id !== 'string' ||
      typeof game.sequence !== 'number' ||
      typeof game.running !== 'boolean' ||
      !isRecord(game.state) ||
      !['gomoku', 'memory', 'snake', 'tetris'].includes(String(game.gameId))
    )
      throw invalidResponse();
    return game as unknown as GameSessionView;
  }

  async loadPlayerProfile(actorId?: string) {
    const { profile } = await cloudApi(api.loadProfile);
    if (
      !isRecord(profile) ||
      typeof profile.playerId !== 'string' ||
      !isPlayerProfile(profile, actorId ?? profile.playerId)
    ) {
      throw invalidResponse();
    }
    return profile;
  }

  async loadOfficeWorldState() {
    const { world } = await cloudApi(api.world);
    if (!isOfficeWorld(world)) throw invalidResponse();
    return world;
  }

  async saveOfficeWorldState(world: OfficeWorldState): Promise<void> {
    const current = await this.loadOfficeWorldState();
    const settings = ['guestAccessEnabled', 'announcementMessage'] as const;
    for (const key of Object.keys(current) as (keyof OfficeWorldState)[]) {
      if (!settings.some((setting) => setting === key) && JSON.stringify(world[key]) !== JSON.stringify(current[key])) {
        throw new CloudflareApiError(
          403,
          'SERVER_MANAGED_STATE',
          'Chỉ có thể lưu cấu hình văn phòng qua thao tác này.',
        );
      }
    }
    await this.writeSettings(world);
  }

  updateOfficeWorldState(_actorId: string, patch: OfficeWorldPatch) {
    return this.writeSettings(patch);
  }

  private async writeSettings({ guestAccessEnabled, announcementMessage }: Partial<OfficeWorldState>) {
    const { world } = await cloudApi(api.world, 'PATCH', { guestAccessEnabled, announcementMessage });
    if (!isOfficeWorld(world)) throw invalidResponse();
    return world;
  }

  async submitCommand(command: OfficeCommandRequest, actorId = command.playerId) {
    const payload = {
      expectedActorId: actorId,
      command: {
        type: command.type,
        payload: command.payload,
        idempotencyKey: command.idempotencyKey,
        interactionId: command.interactionId,
      },
    };
    const request = () => cloudApi(api.submitCommand, 'POST', payload);
    const { result, serverTimestamp, timeZone } = await request().catch((error: unknown) => {
      if (
        error instanceof CloudflareApiError &&
        (error.status === 0 || error.status >= 500 || error.code === 'WRITE_CONFLICT')
      ) {
        return request();
      }
      throw error;
    });
    if (
      !isRecord(result) ||
      result.ok !== true ||
      !isPlayerProfile(result.profile, actorId) ||
      !isOfficeWorld(result.world) ||
      typeof result.revision !== 'number' ||
      typeof result.commandId !== 'string' ||
      typeof timeZone !== 'string' ||
      typeof serverTimestamp !== 'number' ||
      !Number.isFinite(serverTimestamp) ||
      (result.deduplicated !== undefined && typeof result.deduplicated !== 'boolean') ||
      (result.coinsDelta !== undefined &&
        (typeof result.coinsDelta !== 'number' || !Number.isFinite(result.coinsDelta))) ||
      (result.meta !== undefined && !isRecord(result.meta))
    )
      throw invalidResponse();
    return {
      ok: true,
      profile: result.profile,
      world: result.world,
      revision: result.revision,
      commandId: result.commandId,
      serverTimestamp,
      timeZone,
      deduplicated: result.deduplicated,
      coinsDelta: result.coinsDelta,
      meta: result.meta,
    };
  }

  loadGraphicsQuality(): GraphicsQuality {
    try {
      const value = readSchemaRecord(
        withBrandStorageKeys(globalThis.localStorage ?? null)?.getItem(GRAPHICS_STORAGE_KEY) ?? null,
      )?.quality;
      if (isValidGraphicsQuality(value)) this.graphics = value;
    } catch {
      // This preference can stay in memory when browser storage is unavailable.
    }
    return this.graphics;
  }

  saveGraphicsQuality(quality: GraphicsQuality): void {
    this.graphics = quality;
    try {
      withBrandStorageKeys(globalThis.localStorage ?? null)?.setItem(
        GRAPHICS_STORAGE_KEY,
        JSON.stringify({ schemaVersion: SCHEMA_VERSION, quality }),
      );
    } catch {
      // This preference can stay in memory when browser storage is unavailable.
    }
  }
}
