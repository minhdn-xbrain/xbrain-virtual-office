import type { InteractionActionResult } from '../engine/interaction/interactionTypes';
import type { NetworkPort } from '../../kernel/ports/NetworkPort';
import type { ActivityKind, HiddenObjectSpawn, MiniGameId } from '../../kernel/types/activity';
import type { IdentityPort } from '../../kernel/contracts/IdentityPort';
import type { ActiveModalType } from '../../kernel/types/world';
import type { ZoneId } from '../../kernel/types/zone';
import type { EmoteType } from '../../kernel/types/social';
import type { ToastTone } from '../../kernel/contracts/OfficeClientPort';

interface WorldBindings {
  identity: IdentityPort;
  officeTime(): { now: number; timeZone: string };
  cancelInteraction(): void;
  triggerContextualInteraction(): void;
  changeZone(zone: ZoneId | null, forceChannelUpdate?: boolean): void;
  getRemainingDailyHiddenObjects(): HiddenObjectSpawn[];
  recordActivityEvent(kind: ActivityKind, eventId?: string): void;
  selectGame(gameId: MiniGameId): void;
  collectHiddenObject(objectId: string, interactionId: string): Promise<InteractionActionResult>;
  inspectDesk(deskId: string): void;
  triggerEmote(emote: EmoteType): void;
  notify(message: string, tone: ToastTone): void;
}

export let worldBindings: WorldBindings;
export let networkAdapter: NetworkPort;

export function configureWorldBindings(bindings: WorldBindings, network: NetworkPort): void {
  worldBindings = bindings;
  networkAdapter = network;
}
