let audioCtx: AudioContext | null = null;
let muted = false;

function getContext(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

function playTone(freq: number, duration: number, type: OscillatorType = 'square', gainVal = 0.05, delay = 0) {
  const ctx = getContext();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
  gain.gain.setValueAtTime(gainVal, ctx.currentTime + delay);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + delay);
  osc.stop(ctx.currentTime + delay + duration);
}

export function setSoundMuted(value: boolean) {
  muted = value;
}

export function isSoundMuted(): boolean {
  return muted;
}

export function playTileMarkSound() {
  playTone(587.33, 0.08, 'triangle', 0.06);
}

export function playAnnounceSound() {
  playTone(440, 0.08, 'square', 0.04, 0);
  playTone(659.25, 0.12, 'square', 0.04, 0.08);
}

export function playLetterStrikeSound() {
  playTone(523.25, 0.07, 'square', 0.04, 0);
  playTone(783.99, 0.12, 'square', 0.04, 0.07);
}

export function playVictoryFanfare() {
  playTone(523.25, 0.1, 'square', 0.05, 0);
  playTone(659.25, 0.1, 'square', 0.05, 0.1);
  playTone(783.99, 0.1, 'square', 0.05, 0.2);
  playTone(1046.5, 0.3, 'square', 0.06, 0.3);
}
