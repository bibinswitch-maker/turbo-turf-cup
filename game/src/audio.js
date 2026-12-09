// All sound is synthesised with WebAudio: no audio files, so the game stays fully offline.
// A looping crowd bed (filtered noise), a cheer swell for goals, a kick thump, a post clang
// and the referee's whistle. Everything is created lazily on the first user gesture, and
// every call is a no-op until then or when the tab has no AudioContext at all.

export function createAudio() {
  let ctx = null;
  let crowdGain = null;
  let master = null;

  function ensure() {
    if (ctx !== null) return ctx;
    const Ctor = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    startCrowd();
    return ctx;
  }

  function noiseBuffer(seconds) {
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function startCrowd() {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(2);
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 480;
    filter.Q.value = 0.6;
    crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.045;
    source.connect(filter).connect(crowdGain).connect(master);
    source.start();
  }

  function tone(freq, seconds, type, volume, slideTo) {
    if (!ensure()) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + seconds);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
    osc.connect(gain).connect(master);
    osc.start();
    osc.stop(ctx.currentTime + seconds);
  }

  function burst(seconds, volume, freq) {
    if (!ensure()) return;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(seconds);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
    source.connect(filter).connect(gain).connect(master);
    source.start();
  }

  return {
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume();
    },
    kick(power) {
      burst(0.09, 0.25 * Math.min(1, power + 0.25), 700);
    },
    post() {
      tone(1180, 0.35, 'square', 0.08, 900);
    },
    whistle(times) {
      if (!ensure()) return;
      for (let i = 0; i < times; i += 1) {
        setTimeout(() => tone(2350, 0.32, 'square', 0.06, 2250), i * 380);
      }
    },
    cheer(big) {
      if (!ensure() || !crowdGain) return;
      const now = ctx.currentTime;
      crowdGain.gain.cancelScheduledValues(now);
      crowdGain.gain.setValueAtTime(crowdGain.gain.value, now);
      crowdGain.gain.linearRampToValueAtTime(big ? 0.34 : 0.16, now + 0.25);
      crowdGain.gain.exponentialRampToValueAtTime(0.045, now + (big ? 3.2 : 1.4));
      if (big) burst(0.5, 0.12, 2400);
    },
    technique() {
      // A rising charge-up sweep into a boom: the anime technique sound.
      tone(240, 0.5, 'sawtooth', 0.10, 1560);
      setTimeout(() => burst(0.4, 0.3, 500), 300);
    },
    zap() {
      tone(980, 0.16, 'square', 0.07, 220);
    },
    groan() {
      if (!ensure() || !crowdGain) return;
      const now = ctx.currentTime;
      crowdGain.gain.cancelScheduledValues(now);
      crowdGain.gain.setValueAtTime(crowdGain.gain.value, now);
      crowdGain.gain.linearRampToValueAtTime(0.12, now + 0.15);
      crowdGain.gain.exponentialRampToValueAtTime(0.045, now + 1.1);
    },
  };
}
