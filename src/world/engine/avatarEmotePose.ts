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
        lArmX: -2.55,
        rArmX: -2.55,
        lArmZ: 0.32,
        rArmZ: -0.32,
        lift: sitting ? 0 : Math.abs(Math.sin(elapsed * 7.5)) * 0.24,
      };
    case 'clap': {
      const clap = Math.abs(Math.sin(elapsed * 11));
      return { lArmX: -1.25, rArmX: -1.25, lArmZ: -0.38 + clap * 0.28, rArmZ: 0.38 - clap * 0.28 };
    }
    case 'heart':
      return { lArmX: -1.85, rArmX: -1.85, lArmZ: -0.52, rArmZ: 0.52, headRotZ: 0.14 };
    case 'laugh':
      return {
        headRotX: 0.2 + Math.sin(elapsed * 16) * 0.14,
        lArmX: -0.6,
        rArmX: -1.1,
        rArmZ: 0.38,
        lift: sitting ? 0 : Math.abs(Math.sin(elapsed * 13)) * 0.06,
      };
    case 'celebrate':
      return {
        lArmX: -2.7 + Math.sin(elapsed * 10) * 0.26,
        rArmX: -2.7 - Math.sin(elapsed * 10) * 0.26,
        lArmZ: 0.5,
        rArmZ: -0.5,
        lift: sitting ? 0 : Math.abs(Math.sin(elapsed * 6)) * 0.22,
      };
    case 'think':
      return {
        rArmX: -1.75,
        rArmZ: 0.55,
        lArmX: -0.45,
        headRotX: 0.18,
        headRotZ: -0.18 + Math.sin(elapsed * 3) * 0.08,
      };
    case 'thumbsup':
      return { rArmX: -1.55, rArmZ: -0.18, headRotX: -0.08 };
  }
}
