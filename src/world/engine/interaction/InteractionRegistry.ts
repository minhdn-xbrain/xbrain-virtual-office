import { interactionPolicy } from './interactionPolicy';
import type { ArcadeStationAnchor } from '../../config/arcadeStations';
import type { NetworkPlayerSnapshot } from '../../../kernel/types/world';
import type { OfficeMapData } from '../../types/worldTypes';
import type { HiddenObjectSpawn } from '../../../kernel/types/activity';
import type {
  InteractionActionHandler,
  InteractionActionId,
  InteractionTarget,
  InteractionTargetType,
} from './interactionTypes';

/**
 * Central registry for interactive world targets and domain action handlers.
 * Supports Open/Closed extensibility: new object types register here without
 * modifying core resolver or controller loops.
 */
export class InteractionRegistry {
  private targets = new Map<string, InteractionTarget>();
  private handlers = new Map<InteractionActionId, InteractionActionHandler>();

  public registerTarget(target: InteractionTarget): void {
    if (this.targets.has(target.id)) {
      throw new Error(`Duplicate interaction target ID: "${target.id}"`);
    }
    this.targets.set(target.id, target);
  }

  public upsertTarget(target: InteractionTarget): void {
    this.targets.set(target.id, target);
  }

  public unregisterTarget(id: string): boolean {
    return this.targets.delete(id);
  }

  public getTarget(id: string): InteractionTarget | undefined {
    return this.targets.get(id);
  }

  public getAllTargets(): InteractionTarget[] {
    return Array.from(this.targets.values());
  }

  public getTargetsByType(type: InteractionTargetType): InteractionTarget[] {
    const out: InteractionTarget[] = [];
    for (const t of this.targets.values()) {
      if (t.type === type) out.push(t);
    }
    return out;
  }

  public clearTargets(): void {
    this.targets.clear();
  }

  public registerActionHandler(
    actionId: InteractionActionId,
    handler: InteractionActionHandler,
  ): () => void {
    this.handlers.set(actionId, handler);
    return () => {
      if (this.handlers.get(actionId) === handler) {
        this.handlers.delete(actionId);
      }
    };
  }

  public unregisterActionHandler(actionId: InteractionActionId): boolean {
    return this.handlers.delete(actionId);
  }

  public getActionHandler(actionId: InteractionActionId): InteractionActionHandler | undefined {
    return this.handlers.get(actionId);
  }

  public clearAll(): void {
    this.targets.clear();
    this.handlers.clear();
  }
}

export interface OfficeTargetsSource {
  map: Pick<OfficeMapData, 'chairs' | 'desks' | 'snapSlots' | 'deskLamps' | 'interactables'>;
  arcadeStations: readonly ArcadeStationAnchor[];
  hiddenObjects?: readonly HiddenObjectSpawn[];
  remotePlayers?: readonly NetworkPlayerSnapshot[];
  localPet?: {
    id: string;
    nameVi: string;
    x: number;
    y: number;
    z: number;
  } | null;
}

/**
 * Pure builder producing canonical InteractionTarget records for all interactive
 * objects in the 32m × 24m Virtual Office map.
 */
export function buildOfficeInteractionTargets(
  source: OfficeTargetsSource,
): InteractionTarget[] {
  const targets: InteractionTarget[] = [];

  // 1. Chairs (81 seats)
  for (const chair of source.map.chairs) {
    targets.push({
      id: chair.id,
      type: 'chair',
      labelVi:
        chair.kind === 'sofa'
          ? 'Ghế sofa'
          : chair.kind === 'executive'
            ? 'Ghế giám đốc'
            : chair.kind === 'cafe' || chair.kind === 'bench'
              ? 'Ghế khu cà phê'
              : 'Ghế làm việc',
      worldX: chair.x,
      worldY: chair.seatY,
      worldZ: chair.z,
      interactRadius: chair.interactRadius,
      clickPolicy: 'approach-then-interact',
      zoneId: chair.zoneId,
      metadata: { chairId: chair.id, deskId: chair.workstationDeskId },
    });
  }

  // 2. Desks (50 claimable A02 desks + executive/reception)
  for (const desk of source.map.desks) {
    const claimable = interactionPolicy.isClaimableA02Desk(desk);
    targets.push({
      id: desk.id,
      type: 'desk',
      labelVi: claimable
        ? `Bàn làm việc (${interactionPolicy.getDeskDisplayLabelVi(desk.id)})`
        : desk.isExecutive
          ? 'Bàn giám đốc'
          : 'Quầy lễ tân',
      worldX: desk.x,
      worldY: 0.76,
      worldZ: desk.z,
      interactRadius: 1.85,
      clickPolicy: 'approach-then-interact',
      zoneId: desk.zoneId,
      metadata: { deskId: desk.id, isClaimableDesk: claimable },
    });
  }

  // 3. Snap Slots (Laptop / Coffee)
  for (const slot of source.map.snapSlots) {
    targets.push({
      id: slot.slotId,
      type: 'snap-slot',
      labelVi: slot.labelVi,
      worldX: slot.position.x,
      worldY: slot.position.y,
      worldZ: slot.position.z,
      interactRadius: slot.interactRadius,
      clickPolicy: 'approach-then-interact',
      zoneId: slot.zoneId,
      metadata: { slotId: slot.slotId },
    });
  }

  // 4. Desk Lamps
  for (const lamp of source.map.deskLamps) {
    targets.push({
      id: lamp.id,
      type: 'desk-lamp',
      labelVi: 'Đèn bàn làm việc',
      worldX: lamp.x,
      worldY: lamp.y,
      worldZ: lamp.z,
      interactRadius: lamp.interactRadius,
      clickPolicy: 'approach-then-interact',
      zoneId: lamp.zoneId,
      metadata: { lampId: lamp.id, deskId: lamp.deskId, lampDefaultOn: lamp.defaultOn },
    });
  }

  // 5. Functional World Interactables (Coffee machine, Announcement board, Projector, Gomoku)
  for (const anchor of source.map.interactables) {
    targets.push({
      id: anchor.id,
      type: anchor.kind,
      labelVi: anchor.labelVi,
      worldX: anchor.x,
      worldY: anchor.y,
      worldZ: anchor.z,
      interactRadius: anchor.interactRadius,
      clickPolicy: 'approach-then-interact',
      zoneId: anchor.zoneId,
    });
  }

  // 6. Arcade Stations (Snake, Tetris, Memory Cards)
  for (const station of source.arcadeStations) {
    targets.push({
      id: station.id,
      type: 'arcade-station',
      labelVi: station.nameVi,
      worldX: station.x,
      worldY: 1.0,
      worldZ: station.z,
      interactRadius: station.interactRadius,
      clickPolicy: 'approach-then-interact',
      zoneId: 'A06',
      metadata: { gameId: station.gameId },
    });
  }

  // 7. Daily Hidden Objects
  if (source.hiddenObjects) {
    for (const obj of source.hiddenObjects) {
      targets.push({
        id: obj.id,
        type: 'hidden-object',
        labelVi: obj.nameVi,
        worldX: obj.x,
        worldY: 0.35,
        worldZ: obj.z,
        interactRadius: 1.75,
        clickPolicy: 'approach-then-interact',
        zoneId: obj.zoneId,
        metadata: { rewardOc: obj.rewardOc },
      });
    }
  }

  // 8. NPCs / Remote Colleagues
  if (source.remotePlayers) {
    for (const npc of source.remotePlayers) {
      targets.push({
        id: `npc:${npc.id}`,
        type: 'npc',
        labelVi: npc.nickname,
        worldX: npc.x,
        worldY: npc.y + 1.0,
        worldZ: npc.z,
        interactRadius: 100,
        clickPolicy: 'select-only',
        zoneId: npc.zoneId ?? undefined,
        metadata: { npcId: npc.id },
      });
    }
  }

  // 9. Equipped Local Pet
  if (source.localPet) {
    targets.push({
      id: `pet:${source.localPet.id}`,
      type: 'pet',
      labelVi: source.localPet.nameVi,
      worldX: source.localPet.x,
      worldY: source.localPet.y + 0.35,
      worldZ: source.localPet.z,
      interactRadius: 2.2,
      clickPolicy: 'approach-then-interact',
      metadata: { petId: source.localPet.id },
    });
  }

  return targets;
}

export const worldInteractionRegistry = new InteractionRegistry();
