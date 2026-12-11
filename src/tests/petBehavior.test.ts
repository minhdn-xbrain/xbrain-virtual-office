import assert from 'node:assert/strict';
import test from 'node:test';
import { petMapWithDoor } from '../world/engine/officeDoors';
import { computeNextPetState, createInitialPetSimState } from '../world/engine/petBehavior';
import { isSafePetPoint, type PetNavigationMap } from '../world/engine/petNavigation';
import { PET_PERSONALITIES } from '../world/engine/petPersonality';
import { OFFICE_MAP_DATA, OFFICE_MEETING_DOOR } from '../world/map/officeMapData';

const open: PetNavigationMap = { halfWidth: 8, halfDepth: 7, colliders: [] };
const owner = { x: 0, z: 0, yaw: 0, isMoving: false, sitting: false };

test('All catalog pet species explore locally, stay asleep and wake for petting', () => {
  for (const [species, personality] of Object.entries(PET_PERSONALITIES)) {
    let pet = createInitialPetSimState(0, 0, 0, open, personality);
    let explored = false;
    for (let i = 0; i < 520; i++) {
      pet = computeNextPetState(pet, owner, open, 0.1, personality);
      if (pet.intent === 'explore') {
        explored = true;
        assert.ok(Math.hypot(pet.x, pet.z) <= personality.exploreRadius + 0.01);
      }
    }
    assert.ok(explored, species);
    assert.equal(pet.intent, 'sleep', species);
    assert.equal(pet.behavior, 'rest', species);
    pet = computeNextPetState(pet, owner, open, 0.1, personality, true);
    assert.equal(pet.intent, 'wake', species);
    for (let i = 0; i < 7; i++) pet = computeNextPetState(pet, owner, open, 0.1, personality, true);
    assert.equal(pet.intent, 'interact', species);
    for (let i = 0; i < 13; i++) pet = computeNextPetState(pet, owner, open, 0.1, personality, true);
    assert.notEqual(pet.intent, 'interact', species);
  }
});

test('A seated owner gets a safe companion resting spot beside the workstation', () => {
  const office = petMapWithDoor(true);
  const seat = OFFICE_MAP_DATA.chairs.find((chair) => chair.workstationDeskId);
  assert.ok(seat);
  const claimedDeskPos = OFFICE_MAP_DATA.desks.find((desk) => desk.id === seat.workstationDeskId);
  assert.ok(claimedDeskPos);
  assert.equal(isSafePetPoint(seat, office), false);
  assert.equal(isSafePetPoint(OFFICE_MEETING_DOOR, office), false);
  const working = { ...owner, x: seat.x, z: seat.z, yaw: seat.facingYaw, sitting: true, seat, claimedDeskPos };
  let pet = createInitialPetSimState(seat.x, seat.z, seat.facingYaw, office);
  for (let i = 0; i < 300; i++) {
    pet = computeNextPetState(pet, working, office, 0.1);
    assert.ok(pet.placed && isSafePetPoint(pet, office));
  }
  assert.equal(pet.intent, 'sleep');
  assert.ok(Math.hypot(pet.x - seat.x, pet.z - seat.z) < 2);
});

test('Blocked pets wait on their side of a solid barrier and recover on confirmed travel', () => {
  const closed: PetNavigationMap = {
    ...open,
    colliders: [{ minX: -0.12, maxX: 0.12, minZ: -7, maxZ: 7, id: 'door', label: 'Door' }],
  };
  const startOwner = { ...owner, x: -1.2 };
  let pet = createInitialPetSimState(startOwner.x, startOwner.z, 0, closed);
  const farSide = { ...owner, x: 1.4, isMoving: true };
  for (let i = 0; i < 85; i++) {
    pet = computeNextPetState(pet, farSide, closed, 0.05);
    assert.ok(pet.x < 0 && isSafePetPoint(pet, closed));
  }
  pet = computeNextPetState(pet, farSide, closed, 0.05, undefined, false, true);
  assert.equal(pet.intent, 'catch-up');
  assert.ok(pet.x > 0 && isSafePetPoint(pet, closed));
  assert.equal(pet.speed, 0);
});

test('Direct pet commands (pet, play, rest, follow) trigger visible intents and replicated behavior modes', () => {
  const personality = Object.values(PET_PERSONALITIES)[0];
  let pet = createInitialPetSimState(0, 0, 0, open, personality);

  // Play command triggers playful intent and replicated 'play' behavior
  pet = computeNextPetState(pet, owner, open, 0.1, personality, false, false, 'play');
  assert.equal(pet.intent, 'play');
  assert.equal(pet.behavior, 'play');

  // Pet command triggers interact intent and replicated 'happy' behavior
  pet = computeNextPetState(pet, owner, open, 0.1, personality, false, false, 'pet');
  assert.equal(pet.intent, 'interact');
  assert.equal(pet.behavior, 'happy');

  // Rest command triggers rest intent and replicated 'rest' behavior
  pet = computeNextPetState(pet, owner, open, 0.1, personality, false, false, 'rest');
  assert.equal(pet.intent, 'rest');
  assert.equal(pet.behavior, 'rest');

  // Follow command wakes pet and returns toward owner in follow mode
  pet = computeNextPetState(pet, { ...owner, x: 2.5 }, open, 0.1, personality, false, false, 'follow');
  assert.ok(pet.intent === 'follow' || pet.intent === 'catch-up');
  assert.equal(pet.behavior, 'follow');
});

test('Play wakes a sleeping pet and then starts the requested reaction', () => {
  const personality = PET_PERSONALITIES.pet_cat;
  let pet = createInitialPetSimState(0, 0, 0, open, personality);
  for (let i = 0; i < 520; i++) pet = computeNextPetState(pet, owner, open, 0.1, personality);
  assert.equal(pet.intent, 'sleep');

  pet = computeNextPetState(pet, owner, open, 0.1, personality, false, false, 'play');
  assert.equal(pet.intent, 'wake');
  for (let i = 0; i < 7; i++) pet = computeNextPetState(pet, owner, open, 0.1, personality);

  assert.equal(pet.intent, 'play');
  assert.equal(pet.behavior, 'play');
});

test('Pet can react again after an intervening Rest command', () => {
  const personality = PET_PERSONALITIES.pet_cat;
  let pet = createInitialPetSimState(0, 0, 0, open, personality);
  pet = computeNextPetState(pet, owner, open, 0.1, personality, true);
  assert.equal(pet.behavior, 'happy');

  pet = computeNextPetState(pet, owner, open, 0.1, personality, false, false, 'rest');
  assert.equal(pet.behavior, 'rest');
  for (let i = 0; i < 3; i++) pet = computeNextPetState(pet, owner, open, 0.1, personality);

  pet = computeNextPetState(pet, owner, open, 0.1, personality, true);
  assert.equal(pet.behavior, 'happy');
});
