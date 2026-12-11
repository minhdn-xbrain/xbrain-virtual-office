import { bootstrapOffice } from '../../app/bootstrap';
import assert from 'node:assert/strict';
import test from 'node:test';
import { HIDDEN_INTERACTION_RADIUS } from '../../../shared/office/commandEvidence';
import { ARCADE_STATIONS } from '../../world/config/arcadeStations';
import { isWorkstationChair } from '../../world/engine/interaction';
import { InteractionCoordinator } from '../../world/engine/interaction/InteractionCoordinator';
import { buildOfficeInteractionTargets, InteractionRegistry } from '../../world/engine/interaction/InteractionRegistry';
import {
  evaluateInteractionTarget,
  resolveWorldContextualInteraction,
} from '../../world/engine/interaction/interactionResolver';
import type { InteractionWorldSnapshot } from '../../world/engine/interaction/interactionTypes';
import { MovementCoordinator } from '../../world/engine/movement/MovementCoordinator';
import { OFFICE_MAP_DATA } from '../../world/map/officeMapData';

function makeBaseSnapshot(overrides: Partial<InteractionWorldSnapshot> = {}): InteractionWorldSnapshot {
  return {
    playerId: 'local-player',
    sessionUser: {
      id: 'local-player',
      username: 'test-employee',
      displayName: 'Test Employee',
      accountType: 'employee',
      roles: ['employee'],
      avatarPresetId: 'minh',
      clothingColorId: 'sky',
      createdAt: 0,
    },
    playerX: 0,
    playerZ: 0,
    sittingChairId: null,
    heldItem: null,
    inputLocked: false,
    lightingMode: 'day',
    occupiedChairIds: new Set<string>(),
    snapSlots: OFFICE_MAP_DATA.snapSlots,
    snapSlotStates: {
      'slot-a02-p1-laptop': { slotId: 'slot-a02-p1-laptop', currentItem: 'laptop', occupiedBy: null },
    },
    deskLayouts: {},
    claimedDeskId: null,
    collectedHiddenObjectIds: new Set<string>(),
    ...overrides,
  };
}

bootstrapOffice();

test('InteractionRegistry rejects duplicate IDs, supports register/unregister, and builds all office targets', () => {
  const reg = new InteractionRegistry();
  const targets = buildOfficeInteractionTargets({
    map: OFFICE_MAP_DATA,
    arcadeStations: ARCADE_STATIONS,
  });

  for (const t of targets) {
    reg.registerTarget(t);
  }

  assert.equal(reg.getTargetsByType('chair').length, OFFICE_MAP_DATA.chairs.length);
  assert.equal(reg.getTargetsByType('arcade-station').length, ARCADE_STATIONS.length);
  assert.ok(reg.getTargetsByType('desk').length >= 50);

  // Duplicate ID must throw
  assert.throws(() => reg.registerTarget(targets[0]), /Duplicate interaction target ID/);

  assert.equal(reg.unregisterTarget(targets[0].id), true);
  assert.equal(reg.getTarget(targets[0].id), undefined);
});

test('Pure resolver enforces 6-level E-key priority, deterministic tie-breaking, and Vietnamese unavailable reasons', () => {
  const targets = buildOfficeInteractionTargets({
    map: OFFICE_MAP_DATA,
    arcadeStations: ARCADE_STATIONS,
  });

  const coffeeMachine = OFFICE_MAP_DATA.interactables.find((i) => i.kind === 'coffee-machine');
  assert.ok(coffeeMachine, 'Coffee machine must exist in map');
  const laptopSlot = OFFICE_MAP_DATA.snapSlots.find((s) => s.slotId === 'slot-a02-p1-laptop');
  assert.ok(laptopSlot, 'A02 laptop snap slot must exist');
  const firstChair = OFFICE_MAP_DATA.chairs[0];

  // Priority 1: Input locked -> null
  assert.equal(
    resolveWorldContextualInteraction(
      targets,
      makeBaseSnapshot({ inputLocked: true, playerX: firstChair.x, playerZ: firstChair.z }),
    ),
    null,
  );

  // Priority 2: Seated -> StandFromChair overrides everything
  const standRes = resolveWorldContextualInteraction(
    targets,
    makeBaseSnapshot({
      sittingChairId: firstChair.id,
      playerX: coffeeMachine.x,
      playerZ: coffeeMachine.z,
    }),
  );
  assert.equal(standRes?.actionId, 'StandFromChair');

  // Priority 3: Place held laptop into compatible empty slot
  const placeRes = resolveWorldContextualInteraction(
    targets,
    makeBaseSnapshot({
      heldItem: 'laptop',
      playerX: laptopSlot.position.x,
      playerZ: laptopSlot.position.z,
      snapSlotStates: {
        [laptopSlot.slotId]: { slotId: laptopSlot.slotId, currentItem: null, occupiedBy: null },
      },
    }),
  );
  assert.equal(placeRes?.actionId, 'PlaceLaptop');

  // Priority 4: Pick up laptop when hands empty
  const pickupRes = resolveWorldContextualInteraction(
    targets,
    makeBaseSnapshot({
      heldItem: null,
      playerX: laptopSlot.position.x,
      playerZ: laptopSlot.position.z,
      snapSlotStates: {
        [laptopSlot.slotId]: { slotId: laptopSlot.slotId, currentItem: 'laptop', occupiedBy: null },
      },
    }),
  );
  assert.equal(pickupRes?.actionId, 'PickUpLaptop');

  // Coffee machine unavailable reason when already holding item
  const coffeeTarget = targets.find((t) => t.id === coffeeMachine.id)!;
  const coffeeEval = evaluateInteractionTarget(
    coffeeTarget,
    makeBaseSnapshot({ heldItem: 'laptop', playerX: coffeeMachine.x, playerZ: coffeeMachine.z }),
  );
  assert.equal(coffeeEval?.available, false);
  assert.equal(coffeeEval?.unavailableReasonVi, 'Bạn đang cầm vật phẩm khác');

  // Occupied chair unavailable reason
  const chairTarget = targets.find((t) => t.id === firstChair.id)!;
  const chairEval = evaluateInteractionTarget(
    chairTarget,
    makeBaseSnapshot({
      occupiedChairIds: new Set([firstChair.id]),
      playerX: firstChair.x,
      playerZ: firstChair.z,
    }),
  );
  assert.equal(chairEval?.available, false);
  assert.equal(chairEval?.unavailableReasonVi, 'Ghế đã có người');

  // OpenDeskEditor reachability on player's own claimed A02 desk
  const claimableDesk = OFFICE_MAP_DATA.desks.find(
    (d) => d.zoneId === 'A02' && !d.isExecutive && !d.isReception && !d.interactiveLaptopSlotId,
  );
  assert.ok(claimableDesk, 'Claimable A02 desk must exist');
  const deskTarget = targets.find((t) => t.id === claimableDesk.id)!;
  const deskEval = evaluateInteractionTarget(
    deskTarget,
    makeBaseSnapshot({
      claimedDeskId: claimableDesk.id,
      playerX: claimableDesk.x,
      playerZ: claimableDesk.z,
    }),
  );
  assert.equal(deskEval?.actionId, 'OpenDeskEditor');
  assert.equal(deskEval?.available, true);
});

test('isWorkstationChair resolves the interactive laptop slot ID', () => {
  const deskWithLaptop = OFFICE_MAP_DATA.desks.find((d) => Boolean(d.interactiveLaptopSlotId));
  assert.ok(deskWithLaptop && deskWithLaptop.interactiveLaptopSlotId);

  const chair = OFFICE_MAP_DATA.chairs.find((c) => c.workstationDeskId === deskWithLaptop.id);
  assert.ok(chair, 'Workstation chair for laptop desk must exist');

  assert.equal(
    isWorkstationChair(
      chair,
      {
        [deskWithLaptop.interactiveLaptopSlotId]: {
          slotId: deskWithLaptop.interactiveLaptopSlotId,
          currentItem: 'laptop',
          occupiedBy: null,
        },
      },
      OFFICE_MAP_DATA.desks,
    ),
    true,
  );

  // Removing laptop from that desk's slot returns false
  assert.equal(
    isWorkstationChair(
      chair,
      {
        [deskWithLaptop.interactiveLaptopSlotId]: {
          slotId: deskWithLaptop.interactiveLaptopSlotId,
          currentItem: null,
          occupiedBy: null,
        },
      },
      OFFICE_MAP_DATA.desks,
    ),
    false,
  );
});

test('InteractionCoordinator: E/Click parity, duplicate execution guard, auto-approach, arrival revalidation, and cancellation', () => {
  const reg = new InteractionRegistry();
  const mv = new MovementCoordinator();
  const coord = new InteractionCoordinator(reg, mv);

  for (const t of buildOfficeInteractionTargets({
    map: OFFICE_MAP_DATA,
    arcadeStations: ARCADE_STATIONS,
  })) {
    reg.registerTarget(t);
  }

  const executed: string[] = [];
  reg.registerActionHandler('OpenAnnouncementBoard', (res) => {
    executed.push(`board:${res.targetId}`);
    return { ok: true };
  });
  reg.registerActionHandler('SitOnChair', (res) => {
    executed.push(`sit:${res.targetId}`);
    return { ok: true };
  });

  const board = OFFICE_MAP_DATA.interactables.find((i) => i.kind === 'announcement-board')!;

  // Same semantic outcome for E-key (triggerContextual) and direct world click when in range
  const nearBoardSnap = makeBaseSnapshot({ playerX: board.x, playerZ: board.z + 0.5 });
  const viaE = coord.triggerContextual(nearBoardSnap);
  const viaClick = coord.interactWithTarget(board.id, nearBoardSnap, OFFICE_MAP_DATA);
  assert.equal(viaE.ok, true);
  assert.equal(viaClick.ok, true);
  assert.equal(viaE.actionId, viaClick.actionId);
  assert.deepEqual(executed, [`board:${board.id}`, `board:${board.id}`]);

  // Distant chair triggers auto-approach -> arrival revalidation fails if occupied before arrival!
  const targetChair = OFFICE_MAP_DATA.chairs.find((c) => c.zoneId === 'A02')!;
  const farSnap = makeBaseSnapshot({
    playerX: OFFICE_MAP_DATA.spawnPoint.x,
    playerZ: OFFICE_MAP_DATA.spawnPoint.z,
  });

  const approachOutcome = coord.interactWithTarget(targetChair.id, farSnap, OFFICE_MAP_DATA);
  assert.equal(approachOutcome.ok, true);
  assert.equal(approachOutcome.phase, 'approaching');
  assert.equal(mv.isActive(), true);

  // Arrival revalidation: chair became occupied while walking -> must NOT execute SitOnChair
  const occupiedArrivalSnap = makeBaseSnapshot({
    playerX: targetChair.x,
    playerZ: targetChair.z + 0.6,
    occupiedChairIds: new Set([targetChair.id]),
  });
  const arrivalFail = coord.handleApproachArrival(targetChair.id, occupiedArrivalSnap);
  assert.equal(arrivalFail.ok, false);
  assert.equal(arrivalFail.phase, 'failed');
  assert.equal(arrivalFail.reasonVi, 'Ghế đã có người');

  // Start another approach and cancel via manual movement input
  const approach2 = coord.interactWithTarget(targetChair.id, farSnap, OFFICE_MAP_DATA);
  assert.equal(approach2.phase, 'approaching');
  mv.cancel('manual-input');
  assert.equal(coord.getState().phase, 'idle');
  assert.equal(coord.getState().pendingTargetId, null);
});

test('hidden pickup auto-approach targets the walkable pickup and revalidates its exact radius', () => {
  const registry = new InteractionRegistry();
  const movement = new MovementCoordinator();
  const coordinator = new InteractionCoordinator(registry, movement);
  const target = {
    id: 'hidden-approach-fixture',
    type: 'hidden-object',
    labelVi: 'Vật phẩm thử',
    worldX: 10.25,
    worldY: 0.35,
    worldZ: 9.25,
    interactRadius: HIDDEN_INTERACTION_RADIUS,
    clickPolicy: 'approach-then-interact',
  } as const;
  registry.registerTarget(target);
  let pickups = 0;
  registry.registerActionHandler('CollectHiddenObject', () => {
    pickups += 1;
    return { ok: true };
  });
  const start = makeBaseSnapshot({ playerX: 12, playerZ: 9.5 });
  assert.equal(coordinator.interactWithTarget(target.id, start, OFFICE_MAP_DATA).phase, 'approaching');
  assert.deepEqual(movement.getState().destination, { x: target.worldX, z: target.worldZ });

  const outside = { ...start, playerX: target.worldX + HIDDEN_INTERACTION_RADIUS + 0.1, playerZ: target.worldZ };
  assert.equal(coordinator.handleApproachArrival(target.id, outside).phase, 'failed');
  assert.equal(pickups, 0);

  assert.equal(coordinator.interactWithTarget(target.id, start, OFFICE_MAP_DATA).phase, 'approaching');
  const inside = { ...start, playerX: target.worldX + 0.25, playerZ: target.worldZ };
  assert.equal(coordinator.handleApproachArrival(target.id, inside).ok, true);
  assert.equal(pickups, 1);
});
