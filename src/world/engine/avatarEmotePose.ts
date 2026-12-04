import type { EmoteType } from '../../kernel/types/social';

interface EmotePose {
  lArmX?: number;
  rArmX?: number;
  lArmZ?: number;
  rArmZ?: number;
  headRotX?: number;
  headRotZ?: number;
  lift?: number;
}

export function getEmotePose(emote: EmoteType, elapsed: number, sitting: boolean): EmotePose {
  switch (emote) {
    case 'wave':
      return { rArmX: -2.65, rArmZ: -0.35 + Math.sin(elapsed * 12) * 0.35, headRotZ: 0.12 };
    case 'happy':
      return {
        lArmX: -2.55, rArmX: -2.55, lArmZ: 0.32, rArmZ: -0.32,
        lift: sitting ? 0 : Math.abs(Math.sin(elapsed * 7.5)) * 0.24,
      };
    case 'clap': {
      const clap = Math.abs(Math.sin(elapsed * 11));
      return { lArmX: -1.25, rArmX: -1.25, lArmZ: -0.38 + clap * 0.28, rArmZ: 0.38 - clap * 0.28 };
    }
    case 'thumbsup':
      return { rArmX: -1.55, rArmZ: -0.18, headRotX: -0.08 };
  }
}
