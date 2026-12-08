import type { WorldAction, WorldBlock, WorldEntity } from '../../../shared/multiplayer/types/world';
import type { WorldObject } from '../../../shared/world/objects';
import type { DeskLayout } from '../types/customization';
import type { SessionUser } from '../types/identity';
import type { ItemBehaviorRequest } from '../types/itemBehavior';
import type { NetworkPlayerSnapshot } from '../types/world';
import type { ZoneInstanceId } from '../types/zone';

export interface LocalZoneWorldSnapshot {
  readonly zoneInstanceId: ZoneInstanceId;
  readonly revision: number;
  readonly fixtures: WorldEntity[];
  readonly entities: WorldEntity[];
  readonly objects: WorldObject[];
  readonly chunks: Record<string, number>;
  readonly blocks: WorldBlock[];
}

export interface LocalWorldActionOutcome {
  readonly ok: boolean;
  readonly error?: string;
  readonly inventoryChanged?: boolean;
  readonly layout?: DeskLayout;
  readonly fixture?: WorldEntity;
  readonly entity?: WorldEntity;
  readonly removeEntityId?: string;
  readonly object?: WorldObject;
  readonly removeObjectId?: string;
  readonly chunkId?: string;
  readonly block?: WorldBlock;
  readonly removeBlockKey?: string;
  readonly objectId?: string;
  readonly objectRevision?: number;
  readonly revision?: number;
}

export interface LocalWorldItemsPort {
  loadWorldFixtures(actorId: string): Promise<WorldEntity[]>;
  loadZoneWorldState?(zoneInstanceId?: ZoneInstanceId): Promise<LocalZoneWorldSnapshot>;
  interactWithItem(
    actorId: string,
    position: { x: number; z: number },
    key: string,
    action: ItemBehaviorRequest,
  ): Promise<{ ok: boolean; error?: string; layout?: DeskLayout; fixture?: WorldEntity; revision?: number }>;
  applyWorldAction?(
    user: SessionUser,
    player: Pick<NetworkPlayerSnapshot, 'id' | 'x' | 'y' | 'z' | 'rotationY'>,
    players: readonly Pick<NetworkPlayerSnapshot, 'id' | 'x' | 'z'>[],
    key: string,
    action: WorldAction,
  ): Promise<LocalWorldActionOutcome>;
}
