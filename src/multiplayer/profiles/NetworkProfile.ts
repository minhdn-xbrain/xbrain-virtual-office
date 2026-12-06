import { CHECKPOINT_HZ } from '../../../shared/multiplayer/protocol/version';

export interface NetworkProfile {
  checkpointHz: number;
  fallbackHz: number;
  visualHz: number;
  interpolationMs: number;
  correctionThreshold: number;
}

export const OfficeProfile: NetworkProfile = {
  checkpointHz: CHECKPOINT_HZ,
  fallbackHz: CHECKPOINT_HZ,
  visualHz: 40,
  interpolationMs: 240,
  correctionThreshold: 0.05,
};
export const ExplorationProfile: NetworkProfile = { ...OfficeProfile, visualHz: 30, interpolationMs: 260 };
export const CombatProfile: NetworkProfile = {
  ...OfficeProfile,
  visualHz: 60,
  interpolationMs: 200,
  correctionThreshold: 0.02,
};
