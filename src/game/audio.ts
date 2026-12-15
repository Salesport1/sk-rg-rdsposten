// Procedural Web Audio API synthesizer for Nordic postal delivery SFX & subtle vehicle feedback

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastFootstepAt = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(m: boolean) {
    this.muted = m;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock() {
    this.ensureContext();
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playFootstep(isInside: boolean) {
    const now = performance.now();
    if (now - this.lastFootstepAt < 290) return;
    this.lastFootstepAt = now;
    if (isInside) {
      this.playTone(190, 95, 0.06, 'triangle', 0.035);
    } else {
      this.playTone(135, 75, 0.055, 'sine', 0.03);
    }
  }

  public playBikeBell() {
    // Classic Nordic double-ring bicycle bell
    this.playTone(1760, 1740, 0.14, 'sine', 0.11, 0);
    this.playTone(2637, 2600, 0.12, 'sine', 0.06, 0);
    this.playTone(1760, 1740, 0.18, 'sine', 0.11, 0.12);
    this.playTone(2637, 2600, 0.16, 'sine', 0.06, 0.12);
  }

  public playTruckHorn() {
    this.playTone(220, 215, 0.22, 'sawtooth', 0.07, 0);
    this.playTone(277, 272, 0.22, 'sawtooth', 0.06, 0);
  }

  public playBoatHorn() {
    this.playTone(146, 142, 0.48, 'sawtooth', 0.08, 0);
    this.playTone(220, 215, 0.48, 'triangle', 0.05, 0);
  }

  public playMountVehicle(type: 'bike' | 'truck' | 'boat') {
    if (type === 'bike') {
      this.playTone(440, 587, 0.11, 'triangle', 0.08);
    } else if (type === 'truck') {
      this.playTone(110, 165, 0.18, 'sawtooth', 0.07);
      this.playTone(220, 220, 0.12, 'triangle', 0.05, 0.08);
    } else {
      this.playTone(130, 196, 0.22, 'sine', 0.09);
      this.playTone(260, 320, 0.18, 'triangle', 0.06, 0.07);
    }
  }

  public playDeliverLetter() {
    // Crisp mailbox slot clack + bright two-note chime
    this.playTone(320, 180, 0.07, 'triangle', 0.08, 0);
    this.playTone(587.33, 587.33, 0.12, 'sine', 0.11, 0.06);
    this.playTone(880, 880, 0.2, 'sine', 0.12, 0.14);
  }

  public playDeliverPackage() {
    // Solid parcel thud + warm three-note Nordic post horn motif
    this.playTone(140, 65, 0.11, 'triangle', 0.13, 0);
    this.playTone(523.25, 523.25, 0.12, 'triangle', 0.1, 0.07);
    this.playTone(659.25, 659.25, 0.12, 'triangle', 0.1, 0.16);
    this.playTone(783.99, 783.99, 0.24, 'sine', 0.12, 0.25);
  }

  public playFikaBoost() {
    // Warm café espresso / kanelbulle chime
    this.playTone(523.25, 523.25, 0.1, 'sine', 0.09, 0);
    this.playTone(659.25, 659.25, 0.1, 'sine', 0.09, 0.08);
    this.playTone(783.99, 783.99, 0.14, 'sine', 0.09, 0.16);
    this.playTone(1046.5, 1046.5, 0.22, 'sine', 0.1, 0.24);
  }

  public playShiftComplete() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.playTone(f, f, 0.24, 'triangle', 0.11, idx * 0.11);
    });
  }

  public playDoorEnter() {
    // Shop bell ding!
    this.playTone(1318.5, 1318.5, 0.18, 'sine', 0.08, 0);
    this.playTone(1567.98, 1567.98, 0.22, 'sine', 0.07, 0.09);
  }
}

export const soundEngine = new SoundEngine();
