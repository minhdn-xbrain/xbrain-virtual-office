import { createAudioPreference } from '../../infrastructure/persistence/audioPreference';

/**
 * Pure Web Audio API procedural sound effects synthesizer.
 * Zero external MP3/WAV files. Lazily initializes and resumes a single AudioContext
 * strictly after a valid user gesture, with full error isolation.
 */

export type SoundEffectKind =
  | 'footstep'
  | 'chairSit'
  | 'chairStand'
  | 'itemPickup'
  | 'itemPlace'
  | 'chatSent'
  | 'chatReceived'
  | 'itemSwitch'
  | 'wave'
  | 'coinEarned'
  | 'giftSent'
  | 'achievementUnlock'
  | 'hiddenCollect';

export class OfficeAudioManager {
  private ctx: AudioContext | null = null;
  private enabled: boolean;
  private unlocked = false;
  private radio?: { id: string; timer: ReturnType<typeof setInterval> };
  get activeRadioId() {
    return this.radio?.id;
  }
  private lastFootstepTime = 0;
  private footstepToggle = false;
  private playedChatIds = new Set<string>();
  private playedEventsLog: SoundEffectKind[] = [];

  constructor(private readonly preference = createAudioPreference()) {
    this.enabled = preference.load();
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isUnlocked(): boolean {
    return this.unlocked;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    this.preference.save(next);
    if (next && this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        this.unlocked = false;
      });
    }
  }

  public toggleEnabled(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  /**
   * Call from a real user gesture (pointerdown / keydown / button click)
   * to create or resume the single shared AudioContext without triggering autoplay warnings.
   */
  public unlockFromUserGesture(): boolean {
    if (typeof window === 'undefined') return false;
    const nav =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & {
            userActivation?: { hasBeenActive: boolean; isActive: boolean };
          })
        : null;
    if (nav?.userActivation && !nav.userActivation.hasBeenActive && !nav.userActivation.isActive) {
      return false;
    }

    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          // Suspended until next active user interaction
        });
      }
      this.unlocked = true;
      return true;
    } catch {
      return false;
    }
  }

  public getRecentPlayedSounds(): readonly SoundEffectKind[] {
    return this.playedEventsLog;
  }

  private recordPlayed(kind: SoundEffectKind): void {
    this.playedEventsLog.push(kind);
    if (this.playedEventsLog.length > 40) {
      this.playedEventsLog.shift();
    }
  }

  private getReadyContext(): AudioContext | null {
    if (!this.enabled || !this.unlocked || !this.ctx) return null;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
      return null;
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    peakGain: number,
    wave: OscillatorType = 'sine',
    delaySec = 0,
  ): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = wave;
      osc.frequency.setValueAtTime(Math.max(40, freqStart), now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.012, durationSec * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + durationSec + 0.015);
      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // Ignore cleanup errors
        }
      };
    } catch {
      // Audio errors must never break game logic
    }
  }

  public playFootstep(nowMs = performance.now()): void {
    if (!this.enabled) return;
    if (nowMs - this.lastFootstepTime < 310) return;
    this.lastFootstepTime = nowMs;
    this.footstepToggle = !this.footstepToggle;

    const baseFreq = this.footstepToggle ? 155 : 138;
    this.playTone(baseFreq, 68, 0.055, 0.045, 'triangle');
    this.recordPlayed('footstep');
  }

  public playChairSit(): void {
    if (!this.enabled) return;
    this.playTone(210, 125, 0.09, 0.065, 'triangle');
    this.playTone(130, 95, 0.07, 0.04, 'sine', 0.055);
    this.recordPlayed('chairSit');
  }

  public playChairStand(): void {
    if (!this.enabled) return;
    this.playTone(135, 220, 0.095, 0.06, 'triangle');
    this.playTone(240, 290, 0.06, 0.035, 'sine', 0.05);
    this.recordPlayed('chairStand');
  }

  public playItemPickup(): void {
    if (!this.enabled) return;
    this.playTone(440, 587, 0.08, 0.07, 'sine');
    this.playTone(587, 740, 0.09, 0.055, 'sine', 0.06);
    this.recordPlayed('itemPickup');
  }

  public playItemPlace(): void {
    if (!this.enabled) return;
    this.playTone(340, 210, 0.065, 0.07, 'triangle');
    this.playTone(260, 190, 0.055, 0.045, 'sine', 0.04);
    this.recordPlayed('itemPlace');
  }

  public startRadio(id: string): void {
    this.stopRadio();
    if (!this.unlocked) return;
    const chords = [
      [196, 293.66, 392],
      [174.61, 261.63, 349.23],
      [164.81, 246.94, 329.63],
      [130.81, 196, 261.63],
    ];
    let step = 0;
    const phrase = () => {
      const chord = chords[step++ % chords.length];
      chord.forEach((note, index) => this.playTone(note, note, 0.54, 0.013, 'sine', index * 0.25));
    };
    phrase();
    this.radio = { id, timer: setInterval(phrase, 1075) };
  }

  public stopRadio(id?: string): void {
    if (!this.radio || (id && id !== this.radio.id)) return;
    clearInterval(this.radio.timer);
    this.radio = undefined;
  }

  public playItemSwitch(isOn: boolean): void {
    if (!this.enabled) return;
    this.playTone(isOn ? 520 : 380, isOn ? 640 : 280, 0.05, 0.05, 'triangle');
    this.recordPlayed('itemSwitch');
  }

  public playWave(): void {
    if (!this.enabled) return;
    this.playTone(523, 659, 0.09, 0.06, 'sine');
    this.playTone(659, 784, 0.11, 0.05, 'sine', 0.07);
    this.recordPlayed('wave');
  }

  public playChatSent(messageId: string): boolean {
    if (!this.enabled || this.playedChatIds.has(messageId)) return false;
    this.rememberChatId(messageId);
    this.playTone(587, 740, 0.08, 0.06, 'sine');
    this.recordPlayed('chatSent');
    return true;
  }

  public playChatReceived(messageId: string): boolean {
    if (!this.enabled || this.playedChatIds.has(messageId)) return false;
    this.rememberChatId(messageId);
    this.playTone(494, 659, 0.085, 0.055, 'sine');
    this.playTone(659, 659, 0.07, 0.04, 'sine', 0.075);
    this.recordPlayed('chatReceived');
    return true;
  }

  public playCoinEarned(): void {
    if (!this.enabled) return;
    this.playTone(659, 880, 0.08, 0.065, 'sine');
    this.playTone(880, 1046, 0.11, 0.06, 'sine', 0.065);
    this.recordPlayed('coinEarned');
  }

  public playGiftSent(): void {
    if (!this.enabled) return;
    this.playTone(523, 659, 0.08, 0.06, 'triangle');
    this.playTone(659, 784, 0.08, 0.06, 'triangle', 0.06);
    this.playTone(784, 1046, 0.12, 0.055, 'sine', 0.12);
    this.recordPlayed('giftSent');
  }

  public playAchievementUnlock(): void {
    if (!this.enabled) return;
    this.playTone(523, 659, 0.09, 0.065, 'sine');
    this.playTone(659, 784, 0.09, 0.065, 'sine', 0.08);
    this.playTone(784, 1046, 0.16, 0.07, 'sine', 0.16);
    this.recordPlayed('achievementUnlock');
  }

  public playHiddenCollect(): void {
    if (!this.enabled) return;
    this.playTone(587, 784, 0.075, 0.065, 'triangle');
    this.playTone(784, 1174, 0.12, 0.06, 'sine', 0.06);
    this.recordPlayed('hiddenCollect');
  }

  private rememberChatId(id: string): void {
    this.playedChatIds.add(id);
    if (this.playedChatIds.size > 200) {
      const oldest = this.playedChatIds.values().next().value;
      if (oldest) this.playedChatIds.delete(oldest);
    }
  }
}

export const audioManager = new OfficeAudioManager();
