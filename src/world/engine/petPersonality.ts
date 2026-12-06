export type PetSpecies = 'pet_corgi' | 'pet_cat' | 'pet_shiba' | 'pet_duck';

export interface PetPersonality {
  followDistance: number;
  minimumDistance: number;
  heelAngle: number;
  pace: number;
  acceleration: number;
  turnRate: number;
  restAfter: number;
  sleepAfter: number;
  exploreRadius: number;
  exploreChance: number;
  playChance: number;
  greeting: number;
  reactionDuration: number;
  reactionCooldown: number;
  blinkEvery: number;
  stride: number;
  legSwing: number;
  bounce: number;
  roll: number;
  tailSwing: number;
  curl: number;
  headTilt: number;
  wingFlap: number;
}

export const PET_PERSONALITIES: Record<PetSpecies, PetPersonality> = {
  pet_corgi: {
    followDistance: 1.18,
    minimumDistance: 0.81,
    heelAngle: 0.28,
    pace: 1.02,
    acceleration: 8,
    turnRate: 10,
    restAfter: 4,
    sleepAfter: 24,
    exploreRadius: 1.9,
    exploreChance: 0.36,
    playChance: 0.62,
    greeting: 0.9,
    reactionDuration: 0.96,
    reactionCooldown: 1.85,
    blinkEvery: 4.8,
    stride: 12,
    legSwing: 0.58,
    bounce: 0.028,
    roll: 0.07,
    tailSwing: 0.75,
    curl: 0.08,
    headTilt: 0.23,
    wingFlap: 0,
  },
  pet_cat: {
    followDistance: 1.48,
    minimumDistance: 1.0,
    heelAngle: -0.46,
    pace: 0.86,
    acceleration: 6,
    turnRate: 8,
    restAfter: 3.6,
    sleepAfter: 17,
    exploreRadius: 2.65,
    exploreChance: 0.78,
    playChance: 0.33,
    greeting: 0.22,
    reactionDuration: 1.12,
    reactionCooldown: 2.3,
    blinkEvery: 3.8,
    stride: 9.3,
    legSwing: 0.45,
    bounce: 0.013,
    roll: 0.025,
    tailSwing: 0.43,
    curl: 0.95,
    headTilt: 0.32,
    wingFlap: 0,
  },
  pet_shiba: {
    followDistance: 1.36,
    minimumDistance: 0.87,
    heelAngle: 0.38,
    pace: 1.12,
    acceleration: 10,
    turnRate: 13,
    restAfter: 4.4,
    sleepAfter: 29,
    exploreRadius: 2.2,
    exploreChance: 0.49,
    playChance: 0.76,
    greeting: 1,
    reactionDuration: 0.88,
    reactionCooldown: 1.7,
    blinkEvery: 5.3,
    stride: 10.8,
    legSwing: 0.66,
    bounce: 0.031,
    roll: 0.046,
    tailSwing: 0.43,
    curl: 0.14,
    headTilt: 0.17,
    wingFlap: 0,
  },
  pet_duck: {
    followDistance: 1.26,
    minimumDistance: 0.91,
    heelAngle: -0.34,
    pace: 0.92,
    acceleration: 6.8,
    turnRate: 9,
    restAfter: 4.6,
    sleepAfter: 21,
    exploreRadius: 2.15,
    exploreChance: 0.64,
    playChance: 0.54,
    greeting: 0.78,
    reactionDuration: 1.02,
    reactionCooldown: 2,
    blinkEvery: 4.4,
    stride: 14,
    legSwing: 0.66,
    bounce: 0.023,
    roll: 0.14,
    tailSwing: 0.23,
    curl: 0.05,
    headTilt: 0.19,
    wingFlap: 0.98,
  },
};

export function resolvePetSpecies(model: string | undefined): PetSpecies {
  switch (model) {
    case 'pet_corgi':
    case 'pet_cat':
    case 'pet_shiba':
    case 'pet_duck':
      return model;
    default:
      return 'pet_corgi';
  }
}
