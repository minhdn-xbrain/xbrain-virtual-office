import type { PetBehaviorMode } from '../../kernel/types/inventory';
import { dampAngle } from './movement';
import { hasWalkableLine, type GridPoint } from './navigation';
import { PET_PERSONALITIES, type PetPersonality } from './petPersonality';
import {
  advancePetTravel,
  findSafePetSpot,
  isSafePetPoint,
  PET_MAX_SPEED,
  PET_RADIUS,
  type PetNavigationMap,
  type PetTravel,
} from './petNavigation';

export { findSafePetSpot, PET_MAX_SPEED, PET_RADIUS } from './petNavigation';
export const PET_FOLLOW_TARGET_DIST = PET_PERSONALITIES.pet_corgi.followDistance;
export const PET_REST_IDLE_SECONDS = PET_PERSONALITIES.pet_corgi.restAfter;
export const PET_TELEPORT_SNAP_DIST = 7.5;

export type PetIntent =
  'follow' | 'idle' | 'rest' | 'sleep' | 'wake' | 'explore' | 'play' | 'greet' | 'interact' | 'catch-up' | 'recover';
export type PetExpression = 'neutral' | 'curious' | 'relaxed' | 'sleepy' | 'happy' | 'excited';
export type PetCommandAction = 'pet' | 'play' | 'follow' | 'rest';

export interface PetPresentation {
  speed: number;
  walkPhase: number;
  rest: number;
  sleep: number;
  reaction: number;
  wake: number;
  lookYaw: number;
  expression: PetExpression;
}

export interface PetSimState extends GridPoint, PetTravel {
  yaw: number;
  // Existing wire presentation mode. Locomotion, intent and expression live separately.
  behavior: PetBehaviorMode;
  intent: PetIntent;
  intentAge: number;
  idleTimerSec: number;
  walkPhase: number;
  isMoving: boolean;
  placed: boolean;
  target: GridPoint | null;
  targetIn: number;
  ownerX: number;
  ownerZ: number;
  ownerWasMoving: boolean;
  moodIn: number;
  greetIn: number;
  interactIn: number;
  playAfterWake: boolean;
  random: number;
}

export interface PetOwnerContext extends GridPoint {
  yaw: number;
  isMoving: boolean;
  sitting: boolean;
  claimedDeskPos?: GridPoint | null;
  seat?: GridPoint | null;
  interest?: GridPoint | null;
}

const defaultPersonality = PET_PERSONALITIES.pet_corgi;
const STILL_TRAVEL: PetTravel = { speed: 0, blockedFor: 0, replanIn: 0, route: null };
const EMPTY_POINT = { x: 0, z: 0 };
const AMBIENT_WAIT = 5;
const GREETING_COOLDOWN = 19;

export function createInitialPetSimState(
  x: number,
  z: number,
  yaw: number,
  map?: PetNavigationMap,
  personality = defaultPersonality,
  seed = 1,
): PetSimState {
  const spawn = map ? findSafePetSpot(x, z, yaw, personality.followDistance, map) : null;
  const point = spawn ?? {
    x: x - Math.sin(yaw) * personality.followDistance,
    z: z - Math.cos(yaw) * personality.followDistance,
  };
  return {
    ...point,
    ...STILL_TRAVEL,
    yaw,
    behavior: 'follow',
    intent: 'greet',
    intentAge: 0,
    idleTimerSec: 0,
    walkPhase: 0,
    isMoving: false,
    placed: map ? spawn !== null : true,
    target: null,
    targetIn: 0,
    ownerX: x,
    ownerZ: z,
    ownerWasMoving: false,
    moodIn: AMBIENT_WAIT,
    greetIn: GREETING_COOLDOWN,
    interactIn: 0,
    playAfterWake: false,
    random: seed >>> 0,
  };
}

function nextRandom(seed: number) {
  return (Math.imul(seed, 1664525) + 1013904223) >>> 0;
}

function moveTarget(owner: PetOwnerContext, personality: PetPersonality, rest: boolean, map: PetNavigationMap) {
  const anchor = rest ? (owner.seat ?? owner) : owner;
  const desk = owner.claimedDeskPos;
  const awayFromDesk =
    desk &&
    Math.hypot(anchor.x - desk.x, anchor.z - desk.z) > 0.25 &&
    Math.hypot(anchor.x - desk.x, anchor.z - desk.z) < 3;
  const yaw =
    rest && awayFromDesk ? Math.atan2(desk.x - anchor.x, desk.z - anchor.z) : owner.yaw + personality.heelAngle;
  const distance = rest ? Math.max(0.9, personality.minimumDistance + 0.08) : personality.followDistance;
  const from = isSafePetPoint(owner, map) ? owner : undefined;
  return (
    findSafePetSpot(anchor.x, anchor.z, yaw, distance, map, from) ??
    findSafePetSpot(anchor.x, anchor.z, yaw, distance, map)
  );
}

function exploreTarget(
  owner: PetOwnerContext,
  current: PetSimState,
  p: PetPersonality,
  map: PetNavigationMap,
  roll: number,
) {
  const angle = roll * Math.PI * 2;
  const target = {
    x: owner.x + Math.sin(angle) * p.exploreRadius,
    z: owner.z + Math.cos(angle) * p.exploreRadius,
  };
  return isSafePetPoint(target, map) && hasWalkableLine(current, target, map, PET_RADIUS) ? target : null;
}

export function computeNextPetState(
  current: PetSimState,
  owner: PetOwnerContext,
  map: PetNavigationMap,
  rawDt: number,
  p: PetPersonality = defaultPersonality,
  interaction = false,
  travelled = false,
  command: PetCommandAction | null = null,
): PetSimState {
  const dt = Number.isFinite(rawDt) ? Math.min(Math.max(rawDt, 0), 0.1) : 0;
  if (dt === 0 || !Number.isFinite(owner.x) || !Number.isFinite(owner.z) || !Number.isFinite(owner.yaw)) return current;

  const ownerGap = Math.hypot(current.x - owner.x, current.z - owner.z);
  const ownerJump = travelled || Math.hypot(owner.x - current.ownerX, owner.z - current.ownerZ) > 3.8;
  const valid = current.placed && Number.isFinite(current.yaw) && isSafePetPoint(current, map);
  const moving = owner.isMoving && !owner.sitting;
  const idle = moving ? 0 : Math.min(p.sleepAfter + 20, current.idleTimerSec + dt);
  const closeToDesk =
    owner.claimedDeskPos != null && Math.hypot(owner.x - owner.claimedDeskPos.x, owner.z - owner.claimedDeskPos.z) < 3;
  const working = owner.sitting || closeToDesk;
  const restAfter = working ? p.restAfter : p.restAfter + 6;
  const needsFollow =
    ownerGap >
    (current.intent === 'follow' || current.intent === 'catch-up' ? p.followDistance + 0.25 : p.followDistance + 0.66);
  const state: PetSimState = {
    ...current,
    ownerX: owner.x,
    ownerZ: owner.z,
    ownerWasMoving: moving,
    idleTimerSec: idle,
    intentAge: Math.min(120, current.intentAge + dt),
    targetIn: Math.max(0, current.targetIn - dt),
    greetIn: Math.max(0, current.greetIn - dt),
    moodIn: Math.max(0, current.moodIn - dt),
    interactIn: command === 'rest' || command === 'follow' ? 0 : Math.max(0, current.interactIn - dt),
    playAfterWake: false,
  };
  const enter = (intent: PetIntent) => {
    if (state.intent === intent) return;
    state.intent = intent;
    state.intentAge = 0;
    state.target = null;
    state.targetIn = 0;
    state.route = null;
    state.replanIn = 0;
    state.blockedFor = 0;
  };

  if (!valid || ownerJump || ownerGap > PET_TELEPORT_SNAP_DIST) {
    const nearby =
      !valid && current.placed && !ownerJump && ownerGap < 2.45
        ? findSafePetSpot(current.x, current.z, current.yaw, 0.41, map)
        : null;
    const safe = nearby ?? moveTarget(owner, p, owner.sitting, map);
    enter(valid ? 'catch-up' : 'recover');
    const point = safe ?? (valid ? current : EMPTY_POINT);
    Object.assign(state, STILL_TRAVEL, {
      x: point.x,
      z: point.z,
      placed: safe !== null || valid,
      yaw: owner.yaw,
      isMoving: false,
      intent: valid ? 'catch-up' : 'recover',
      intentAge: 0,
      behavior: owner.sitting ? 'rest' : 'follow',
      idleTimerSec: 0,
      greetIn: Math.max(4, state.greetIn),
      target: safe,
      targetIn: 0,
      ownerX: owner.x,
      ownerZ: owner.z,
      ownerWasMoving: moving,
    });
    return state;
  }

  const effectiveInteract = interaction || command === 'pet';
  const waking = current.intent === 'sleep' || (current.intent === 'wake' && state.intentAge < 0.54);
  if (command === 'rest') {
    state.idleTimerSec = Math.max(state.idleTimerSec, restAfter + 0.5);
    state.moodIn = Math.max(state.moodIn, AMBIENT_WAIT);
    enter('rest');
  } else if (command === 'follow') {
    state.idleTimerSec = 0;
    state.moodIn = Math.max(state.moodIn, AMBIENT_WAIT);
    enter(ownerGap > 2.4 ? 'catch-up' : 'follow');
  } else if (command === 'play' || (!command && !interaction && current.playAfterWake && current.intent === 'wake')) {
    state.idleTimerSec = 0;
    state.moodIn = Math.max(state.moodIn, 3.2);
    if (waking) {
      enter('wake');
      state.playAfterWake = true;
    } else {
      state.intent = 'play';
      state.intentAge = 0;
      state.target = null;
      state.targetIn = 0;
      state.route = null;
    }
  } else if (current.blockedFor > 0.8 && current.intent !== 'explore' && current.intent !== 'recover') {
    enter('recover');
  } else if (current.intent === 'recover' && state.intentAge < 0.9 && (needsFollow || owner.sitting)) {
    // Take a route away from the obstacle before resuming the usual follow offset.
  } else if (ownerGap > 2.9 || (moving && needsFollow && ownerGap > p.followDistance + 1.05)) {
    enter('catch-up');
  } else if ((moving || effectiveInteract) && waking) {
    enter('wake');
  } else if (moving && needsFollow) {
    enter('follow');
  } else if (effectiveInteract && state.interactIn === 0) {
    enter('interact');
    state.interactIn = p.reactionCooldown;
  } else if (current.intent === 'wake' && state.intentAge < 0.54) {
    // Let the eyes and head finish waking when the owner is nearby.
  } else if (current.intent === 'interact' && state.intentAge < p.reactionDuration) {
    // A single press has a bounded reaction.
  } else if (
    (moving && !current.ownerWasMoving && current.idleTimerSec > 7 && state.greetIn === 0) ||
    (current.intent === 'greet' && state.intentAge < 0.78 + p.greeting * 0.32 && !owner.sitting)
  ) {
    if (current.intent !== 'greet') state.greetIn = GREETING_COOLDOWN;
    enter('greet');
  } else if (!moving && current.intent === 'sleep') {
    // Keep sleeping until owner movement or an interaction interrupts the pose.
  } else if (!moving && current.intent === 'play' && state.intentAge < 1.8) {
    // Keep the playful pose bounded.
  } else if (
    !moving &&
    (owner.sitting ||
      (idle >= restAfter &&
        (working || (state.moodIn > 0 && current.intent !== 'explore' && current.intent !== 'play'))))
  ) {
    enter(
      idle >= p.sleepAfter && current.intentAge >= 0.85 && current.intent === 'rest' && current.speed < 0.08
        ? 'sleep'
        : 'rest',
    );
  } else if (
    !moving &&
    current.intent === 'explore' &&
    state.intentAge < 3.3 &&
    ownerGap < p.exploreRadius + 0.2 &&
    state.target &&
    current.blockedFor < 0.4
  ) {
    // Keep the chosen point stable until the excursion ends.
  } else if (!moving && needsFollow) {
    enter('follow');
  } else if (!moving && idle > 1.6 && !working && state.moodIn === 0 && current.intent !== 'sleep') {
    state.random = nextRandom(state.random);
    const roll = state.random / 4294967296;
    state.moodIn = AMBIENT_WAIT + roll * 5;
    const destination = roll < p.exploreChance ? exploreTarget(owner, current, p, map, roll / p.exploreChance) : null;
    if (destination) {
      enter('explore');
      state.target = destination;
    } else {
      enter(roll > 1 - p.playChance ? 'play' : idle >= restAfter ? 'rest' : 'idle');
    }
  } else {
    enter('idle');
  }

  const resting = state.intent === 'rest' || state.intent === 'sleep';
  const chasing = state.intent === 'follow' || state.intent === 'catch-up' || state.intent === 'recover';
  const travels = chasing || state.intent === 'explore' || state.intent === 'rest';
  if (
    travels &&
    state.intent !== 'explore' &&
    (state.targetIn === 0 || (state.target && !isSafePetPoint(state.target, map)))
  ) {
    state.target =
      state.intent === 'recover'
        ? (findSafePetSpot(owner.x, owner.z, owner.yaw, p.followDistance, map, current) ??
          findSafePetSpot(current.x, current.z, current.yaw, 0.5, map, current))
        : moveTarget(owner, p, resting, map);
    state.targetIn = resting ? 1.1 : 0.27;
  }
  const travel = advancePetTravel(
    state,
    travels ? state.target : null,
    owner,
    p.minimumDistance,
    map,
    dt,
    state.intent === 'catch-up' ? PET_MAX_SPEED : state.intent === 'explore' ? 1.55 : 3.9 * p.pace,
    p.acceleration,
  );
  const isMoving = travel.speed > 0.06;
  const interest = (state.intent === 'idle' || state.intent === 'explore') && owner.interest ? owner.interest : owner;
  const yaw = isMoving
    ? Math.atan2(travel.x - current.x, travel.z - current.z)
    : state.intent === 'sleep'
      ? current.yaw
      : Math.atan2(interest.x - current.x, interest.z - current.z);
  const behavior: PetBehaviorMode = resting
    ? 'rest'
    : state.intent === 'play'
      ? 'play'
      : state.intent === 'interact'
        ? 'happy'
        : 'follow';
  return {
    ...state,
    ...travel,
    isMoving,
    behavior,
    yaw: dampAngle(current.yaw, yaw, isMoving ? p.turnRate : p.turnRate * 0.48, dt),
    walkPhase: (current.walkPhase + Math.hypot(travel.x - current.x, travel.z - current.z) * p.stride) % (Math.PI * 2),
  };
}

const EXPRESSIONS: Partial<Record<PetIntent, PetExpression>> = {
  idle: 'curious',
  explore: 'curious',
  rest: 'relaxed',
  sleep: 'sleepy',
  wake: 'sleepy',
  greet: 'excited',
  play: 'excited',
  interact: 'happy',
};

export function readPetPresentation(
  state: PetSimState,
  owner: PetOwnerContext,
  p: PetPersonality,
  output: PetPresentation,
) {
  const duration = state.intent === 'play' ? 1.8 : state.intent === 'interact' ? p.reactionDuration : 1.08;
  output.speed = state.speed;
  output.walkPhase = state.walkPhase;
  output.rest = state.behavior === 'rest' && !state.isMoving ? 1 : 0;
  output.sleep = state.intent === 'sleep' ? 1 : 0;
  output.wake = state.intent === 'wake' ? Math.sin(Math.PI * Math.min(1, state.intentAge / 0.54)) : 0;
  output.reaction =
    state.intent === 'greet' || state.intent === 'play' || state.intent === 'interact'
      ? Math.sin(Math.PI * Math.min(1, state.intentAge / duration)) *
        (state.intent === 'interact' || state.intent === 'play' ? 1 : p.greeting)
      : 0;
  const point = EXPRESSIONS[state.intent] === 'curious' ? (owner.interest ?? owner) : owner;
  const angle = Math.atan2(point.x - state.x, point.z - state.z) - state.yaw;
  output.lookYaw = Math.max(-0.65, Math.min(0.65, Math.atan2(Math.sin(angle), Math.cos(angle))));
  output.expression = EXPRESSIONS[state.intent] ?? 'neutral';
}
