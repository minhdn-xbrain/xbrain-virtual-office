import { useEffect, useRef, useState, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { MathUtils, type Group } from 'three';
import type { EquippedPetLoadout } from '../../kernel/types/inventory';
import { LOCAL_PET_INTERACT_RADIUS, updateLocalPetTargetAnchor } from '../engine/interaction/officeInteractionRuntime';
import { getActivePetMap } from '../engine/dynamicCollision';
import { hashStringDeterministic } from '../engine/palette';
import {
  computeNextPetState,
  createInitialPetSimState,
  readPetPresentation,
  type PetCommandAction,
  type PetOwnerContext,
  type PetPresentation,
} from '../engine/petBehavior';
import { isSafePetPoint } from '../engine/petNavigation';
import { PET_PERSONALITIES, type PetSpecies } from '../engine/petPersonality';
import { playerRuntime } from '../engine/playerRuntime';
import { OFFICE_MAP_DATA, OFFICE_MEETING_DOOR } from '../map/officeMapData';
import { useWorldProjection } from '../store/useWorldProjection';
import { useWorldStore } from '../store/useWorldStore';
import { networkAdapter } from '../store/worldBindings';

function nearbyInterest(owner: PetOwnerContext) {
  let best: { x: number; z: number } | null = null;
  let bestDistance = 3.7;
  for (const actor of useWorldProjection.getState().remotePlayers) {
    if (!actor.isMoving) continue;
    const distance = Math.hypot(actor.x - owner.x, actor.z - owner.z);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = actor;
    }
  }
  if (best) return best;
  for (const point of OFFICE_MAP_DATA.interactables) {
    const distance = Math.hypot(point.x - owner.x, point.z - owner.z);
    if (distance > 1 && distance < bestDistance) {
      bestDistance = distance;
      best = point;
    }
  }
  return best;
}

export function createPetPresentation(): PetPresentation {
  return { speed: 0, walkPhase: 0, rest: 0, sleep: 0, reaction: 0, wake: 0, lookYaw: 0, expression: 'neutral' };
}

function initialOwner(): PetOwnerContext {
  return { x: 0, z: 0, yaw: 0, isMoving: false, sitting: false };
}

export function useLocalPetRuntime(
  root: RefObject<Group | null>,
  loadout: EquippedPetLoadout,
  nameVi: string,
  species: PetSpecies,
) {
  const claimedDeskId = useWorldProjection((s) => s.claimedDeskId);
  const closed = useWorldProjection((s) =>
    s.replicatedWorld.entities.some((entity) => entity.id === OFFICE_MEETING_DOOR.id && entity.active === false),
  );
  const chairId = useWorldStore((s) => s.sittingChairId);
  const screen = useWorldStore((s) => s.screen);
  const p = PET_PERSONALITIES[species];
  const [runtime] = useState(() => {
    const initial = createInitialPetSimState(
      playerRuntime.x,
      playerRuntime.z,
      playerRuntime.rotationY,
      getActivePetMap(closed),
      p,
      hashStringDeterministic(`${networkAdapter.localPlayerId}:${loadout.petId}`),
    );
    return {
      sim: initial,
      owner: initialOwner(),
      travel: playerRuntime.positionRevision,
      previousStep: initial,
      relocationAge: 1,
      stepBudget: 0,
      networkBudget: 0,
      anchorBudget: 0,
      interestBudget: 0,
      reactionRequest: 0,
      interactionCooldown: 0,
      pendingCommand: null as PetCommandAction | null,
      lastPublishedBehavior: initial.behavior,
    };
  });
  const animation = useRef(createPetPresentation());
  const desk = OFFICE_MAP_DATA.desks.find((d) => d.id === claimedDeskId);
  const seat = OFFICE_MAP_DATA.chairs.find((chair) => chair.id === chairId);

  useEffect(() => () => updateLocalPetTargetAnchor(null), [loadout.petId]);

  useFrame((_state, rawDt) => {
    const group = root.current;
    if (!group || screen !== 'playing') return;
    const map = getActivePetMap(closed);
    const dt = Math.min(rawDt, 0.15);
    const step = 1 / 30;
    const owner = runtime.owner;
    owner.x = playerRuntime.x;
    owner.z = playerRuntime.z;
    owner.yaw = playerRuntime.rotationY;
    owner.isMoving = playerRuntime.isMoving;
    owner.sitting = playerRuntime.sitting;
    owner.claimedDeskPos = desk;
    owner.seat = seat;
    runtime.interestBudget -= dt;
    if (runtime.interestBudget <= 0) {
      owner.interest = nearbyInterest(owner);
      runtime.interestBudget = 0.65;
    }
    runtime.interactionCooldown = Math.max(0, runtime.interactionCooldown - dt);
    runtime.stepBudget = Math.min(0.15, runtime.stepBudget + dt);
    let travelled = runtime.travel !== playerRuntime.positionRevision;
    let didRelocate = false;
    const previous = runtime.sim;
    while (runtime.stepBudget >= step) {
      const cmd = runtime.pendingCommand;
      runtime.pendingCommand = null;
      const next = computeNextPetState(runtime.sim, owner, map, step, p, runtime.reactionRequest > 0, travelled, cmd);
      const relocated =
        travelled || !runtime.sim.placed || Math.hypot(next.x - runtime.sim.x, next.z - runtime.sim.z) > 0.4;
      didRelocate ||= relocated;
      runtime.previousStep = relocated ? next : runtime.sim;
      runtime.reactionRequest = next.intent === 'interact' ? 0 : Math.max(0, runtime.reactionRequest - step);
      runtime.sim = next;
      runtime.stepBudget -= step;
      runtime.travel = playerRuntime.positionRevision;
      travelled = false;
    }

    const next = runtime.sim;
    const from = runtime.previousStep;
    const blend = runtime.stepBudget / step;
    const renderX = MathUtils.lerp(from.x, next.x, blend);
    const renderZ = MathUtils.lerp(from.z, next.z, blend);
    const yawChange = next.yaw - from.yaw;
    group.position.set(renderX, 0, renderZ);
    group.rotation.y = from.yaw + Math.atan2(Math.sin(yawChange), Math.cos(yawChange)) * blend;
    group.visible = next.placed;
    runtime.relocationAge = didRelocate ? 0 : Math.min(1, runtime.relocationAge + dt * 4.5);
    group.scale.setScalar(1 - 0.12 * (1 - runtime.relocationAge) ** 2);
    readPetPresentation(next, owner, p, animation.current);
    const stride = next.walkPhase - from.walkPhase;
    animation.current.walkPhase = from.walkPhase + Math.atan2(Math.sin(stride), Math.cos(stride)) * blend;

    const executePetCommand = (action: PetCommandAction) => {
      const state = runtime.sim;
      if (!state.placed || !isSafePetPoint(state, map)) {
        return { ok: false, reasonVi: 'Thú cưng đang tìm vị trí an toàn.' };
      }
      const dist = Math.hypot(state.x - playerRuntime.x, state.z - playerRuntime.z);
      if ((action === 'pet' || action === 'play') && dist > LOCAL_PET_INTERACT_RADIUS + 0.6) {
        return { ok: false, reasonVi: 'Hãy tới gần thú cưng hơn.' };
      }
      if ((action === 'pet' || action === 'play') && runtime.interactionCooldown > 0) {
        return { ok: false, reasonVi: 'Thú cưng đang phản ứng. Hãy đợi một chút.' };
      }
      if (action === 'pet') {
        runtime.reactionRequest = 0.75;
        runtime.interactionCooldown = p.reactionCooldown + (state.intent === 'sleep' ? 0.54 : 0);
      } else if (action === 'play') {
        runtime.pendingCommand = 'play';
        runtime.interactionCooldown = Math.max(1.2, p.reactionCooldown);
      } else {
        runtime.pendingCommand = action;
        runtime.interactionCooldown = 0.25;
      }
      return { ok: true };
    };

    runtime.anchorBudget -= dt;
    if (runtime.anchorBudget <= 0 || didRelocate || previous.placed !== next.placed) {
      runtime.anchorBudget = 0.1;
      updateLocalPetTargetAnchor(
        next.placed
          ? {
              id: loadout.petId,
              nameVi,
              x: renderX,
              y: 0,
              z: renderZ,
              getIntent: () => runtime.sim.intent,
              react: () => executePetCommand('pet'),
              command: executePetCommand,
            }
          : null,
      );
    }
    runtime.networkBudget += dt;
    const behaviorChanged = runtime.lastPublishedBehavior !== next.behavior;
    if (next.placed && (runtime.networkBudget >= 0.25 || didRelocate || behaviorChanged)) {
      runtime.networkBudget = 0;
      runtime.lastPublishedBehavior = next.behavior;
      networkAdapter.updateLocalOfficeMetadata?.({
        equippedPet: { ...loadout, behavior: next.behavior, position: [next.x, 0, next.z], yaw: next.yaw },
      });
    }
  });

  return animation;
}
