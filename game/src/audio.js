// All sound is synthesised with WebAudio — short oscillator blips, no audio files.
// Nothing plays until the player first presses a key or clicks (browser autoplay rules).

let context = null;
let muted = false;

/** Call from the first user gesture so later sounds are allowed to play. */
export function unlockAudio() {
  try {
    if (!context) context = new (window.AudioContext || window.webkitAudioContext)();
    if (context.state === 'suspended') void context.resume();
  } catch {
    context = null;
  }
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

export function isMuted() {
  return muted;
}

function blip(frequency, seconds, type, gainValue, slideTo) {
  if (muted || !context) return;
  try {
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, now + seconds);
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + seconds);
  } catch {
    // Sound is garnish: a failure here never stops the game.
  }
}

export function playScanDone() {
  blip(880, 0.18, 'sine', 0.12, 1320);
}

export function playCollect() {
  blip(520, 0.12, 'triangle', 0.14, 780);
  setTimeout(() => blip(780, 0.14, 'triangle', 0.12, 1040), 90);
}

export function playDock() {
  blip(392, 0.16, 'sine', 0.12, 392);
  setTimeout(() => blip(523, 0.2, 'sine', 0.12, 523), 130);
}

export function playHit() {
  blip(160, 0.25, 'sawtooth', 0.16, 70);
}

export function playThrust() {
  blip(90, 0.1, 'sawtooth', 0.03, 120);
}
