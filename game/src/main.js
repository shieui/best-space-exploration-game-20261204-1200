// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer paints
// what is there. The game moves between five screens: title, play, paused, game over
// and survey complete.
//
// ?seed=N fixes the sector. ?shot=title|flight|scan|survey (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createWorld, EVENT_DOCK, EVENT_HARVEST, EVENT_HIT, EVENT_OVER, EVENT_SCAN } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import {
  createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN,
} from './render.js';
import { stageShot } from './shots.js';
import {
  isMuted, playCollect, playDock, playHit, playScanDone, playThrust, toggleMute, unlockAudio,
} from './audio.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, performance.now() / 1000);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, (point) => {
    // A click during play sets a waypoint; on other screens it starts the game.
    if (screen === SCREEN_PLAY) {
      world.state.navTarget = renderer.toWorld(world.state, point.x, point.y);
    }
  });
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let thrustSoundAt = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each find.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Survey started. Scan worlds, collect resources, bank 400 credits.');
  }

  function endGame() {
    screen = world.state.over === 'win' ? SCREEN_WIN : SCREEN_OVER;
    const score = world.score();
    if (score > best) {
      best = score;
      saveBest(best);
    }
    announce(screen === SCREEN_WIN
      ? `Survey complete. Score ${score}.`
      : `Survey over. Score ${score}. Best ${best}.`);
  }

  function handleActions(now) {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      toggleMute();
      announce(isMuted() ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM) {
      unlockAudio();
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_WIN) startGame();
      else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    void now;
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { ax: 0, ay: 0, scan: false, harvest: false, nav: null });
      return;
    }
    const dir = input.direction();
    const events = world.step(STEP, {
      ax: dir.x,
      ay: dir.y,
      scan: input.scanning(),
      harvest: input.acting(),
      nav: world.state.navTarget,
    });
    if (world.state.thrusting && performance.now() - thrustSoundAt > 240) {
      thrustSoundAt = performance.now();
      playThrust();
    }
    if (events & EVENT_SCAN) {
      playScanDone();
      announce('Scan complete. Resources revealed.');
    }
    if (events & EVENT_HARVEST) {
      playCollect();
      announce('Cargo collected.');
    }
    if (events & EVENT_DOCK) {
      playDock();
      announce('Docked at Halcyon Gate.');
    }
    if (events & EVENT_HIT) {
      playHit();
      announce('Hull strike.');
    }
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions(now);
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, now / 1000);
  }

  // Leaving the tab pauses a running game rather than letting the window run out unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Farlight Survey. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
