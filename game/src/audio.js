// Tiny WebAudio synth for game feedback: no audio files, no network. Everything
// is guarded: no AudioContext exists until the first user gesture, and a muted or
// missing context is a silent no-op, never an error.
export function createAudio() {
  let ctx = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    } catch {
      return null;
    }
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (muted) return;
    const ac = ensure();
    if (!ac || ac.state === 'suspended') return;
    try {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ac.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + dur);
      gain.gain.setValueAtTime(vol, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start();
      osc.stop(ac.currentTime + dur);
    } catch {
      // Sound is garnish; a failure here must never break the game.
    }
  }

  return {
    unlock() {
      const ac = ensure();
      if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    pickup() {
      tone(660, 0.09, 'sine', 0.12, 880);
    },
    craft() {
      tone(523, 0.1, 'triangle', 0.14);
      setTimeout(() => tone(784, 0.14, 'triangle', 0.14), 90);
    },
    hurt() {
      tone(150, 0.18, 'sawtooth', 0.16, 90);
    },
    kill() {
      tone(320, 0.16, 'square', 0.1, 120);
    },
    eat() {
      tone(440, 0.08, 'sine', 0.1, 620);
    },
  };
}
