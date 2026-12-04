// The screenshot scenes behind ?shot=title|flight|scan|survey. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, steered by a
// simple autopilot (fly to the nearest unscanned world, scan it, collect what it
// holds, dock when the hold is full or the tanks run low), so every frame is what
// a real game looks like and the same seed always gives the same frame.

import { HARVEST, SCAN, SHIP, STATION, STEP } from './config.js';
import { EVENT_OVER, OVER_WIN } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';

const TITLE_SECONDS = 6;
const FLIGHT_SECONDS = 45;
const SURVEY_SECONDS = 260;
const MAX_SIM_SECONDS = 300;

/** Thrust that steers the ship toward (tx, ty), slowing to `arriveSpeed` on arrival. */
function steer(ship, tx, ty, arriveSpeed) {
  const dx = tx - ship.x;
  const dy = ty - ship.y;
  const d = Math.hypot(dx, dy);
  if (d < 1) return { ax: 0, ay: 0 };
  const want = Math.min(SHIP.maxSpeed * 0.7, Math.max(arriveSpeed, d * 0.9));
  const dvx = (dx / d) * want - ship.vx;
  const dvy = (dy / d) * want - ship.vy;
  const mag = Math.hypot(dvx, dvy);
  if (mag < 8) return { ax: 0, ay: 0 };
  return { ax: dvx / mag, ay: dvy / mag };
}

/** Push away from any rock close enough to matter. */
function avoidRocks(ship, asteroids, ax, ay) {
  let rx = ax;
  let ry = ay;
  for (const rock of asteroids) {
    const dx = ship.x - rock.x;
    const dy = ship.y - rock.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.01 && d < 170) {
      const push = (170 - d) / 170;
      rx += (dx / d) * push * 1.6;
      ry += (dy / d) * push * 1.6;
    }
  }
  const mag = Math.hypot(rx, ry);
  if (mag > 1) {
    rx /= mag;
    ry /= mag;
  }
  return { ax: rx, ay: ry };
}

function nearestUnscanned(state) {
  let best = null;
  let bestD = Infinity;
  for (const planet of state.planets) {
    if (planet.scanned) continue;
    const d = Math.hypot(state.ship.x - planet.x, state.ship.y - planet.y);
    if (d < bestD) {
      bestD = d;
      best = planet;
    }
  }
  return best;
}

function nearestUnharvested(state) {
  let best = null;
  let bestD = Infinity;
  for (const planet of state.planets) {
    if (!planet.scanned || planet.harvested) continue;
    const d = Math.hypot(state.ship.x - planet.x, state.ship.y - planet.y);
    if (d < bestD) {
      bestD = d;
      best = planet;
    }
  }
  return best;
}

/**
 * One autopilot decision: where to go and which keys to hold. The pilot works the
 * survey loop — scan, collect, dock — the way a careful player would.
 */
export function autopilot(state, world) {
  const ship = state.ship;
  const ctrl = { ax: 0, ay: 0, scan: false, harvest: false, nav: null };
  const cargoUsed = world.cargoUsed();
  const needsDock = ship.fuel < 32 || cargoUsed >= SHIP.cargoMax - 2;
  const speed = Math.hypot(ship.vx, ship.vy);

  let target = null;
  let mode = 'fly';
  if (needsDock) {
    target = { x: STATION.x, y: STATION.y };
    mode = 'dock';
  } else {
    // Collect before exploring further: a scanned world pays only once its cargo
    // is aboard, and flying home with a full hold is what funds the next leg.
    const unharvested = nearestUnharvested(state);
    if (unharvested) {
      target = unharvested;
      mode = 'harvest';
    } else {
      const unscanned = nearestUnscanned(state);
      if (unscanned) {
        target = unscanned;
        mode = 'scan';
      } else {
        target = { x: STATION.x, y: STATION.y };
        mode = 'dock';
      }
    }
  }

  const gateD = Math.hypot(ship.x - STATION.x, ship.y - STATION.y) - STATION.radius;
  if (mode === 'dock') {
    if (gateD <= STATION.dockReach * 0.8 && speed < STATION.dockMaxSpeed) {
      ctrl.harvest = true;
      return ctrl;
    }
    const steered = steer(ship, STATION.x, STATION.y, 60);
    const safe = avoidRocks(ship, state.asteroids, steered.ax, steered.ay);
    ctrl.ax = safe.ax;
    ctrl.ay = safe.ay;
    return ctrl;
  }

  const gap = Math.hypot(ship.x - target.x, ship.y - target.y) - target.radius;
  if (mode === 'scan') {
    if (gap <= SCAN.range * 0.8) {
      ctrl.scan = true;
      // Hold station: kill drift so the scan ring sits still.
      const steered = steer(ship, ship.x - ship.vx * 0.5, ship.y - ship.vy * 0.5, 0);
      ctrl.ax = steered.ax;
      ctrl.ay = steered.ay;
      return ctrl;
    }
    const steered = steer(ship, target.x, target.y, 90);
    const safe = avoidRocks(ship, state.asteroids, steered.ax, steered.ay);
    ctrl.ax = safe.ax;
    ctrl.ay = safe.ay;
    return ctrl;
  }

  // mode === 'harvest': ease in slow beside the body, then hold the action key.
  if (gap <= HARVEST.reach * 0.8 && speed < HARVEST.maxSpeed) {
    ctrl.harvest = true;
    const steered = steer(ship, ship.x - ship.vx * 0.5, ship.y - ship.vy * 0.5, 0);
    ctrl.ax = steered.ax;
    ctrl.ay = steered.ay;
    return ctrl;
  }
  const steered = steer(ship, target.x, target.y, 55);
  const safe = avoidRocks(ship, state.asteroids, steered.ax, steered.ay);
  ctrl.ax = safe.ax;
  ctrl.ay = safe.ay;
  return ctrl;
}

/** Run the world forward `seconds` under the autopilot, or until the run ends. */
function simulate(world, seconds) {
  const steps = Math.min(seconds, MAX_SIM_SECONDS) / STEP;
  for (let i = 0; i < steps; i += 1) {
    const events = world.step(STEP, autopilot(world.state, world));
    if (events & EVENT_OVER) break;
  }
}

/**
 * Set `world` to the named scene (title, flight, scan or survey; any other name is
 * title) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  if (name === 'flight') {
    simulate(world, FLIGHT_SECONDS);
    // Frame the ship mid-approach on the nearest world, engines lit, so the
    // shot shows ship, planet and HUD in one frame whatever the sim reached.
    let nearest = null;
    let nearestD = Infinity;
    for (const planet of state.planets) {
      const d = Math.hypot(state.ship.x - planet.x, state.ship.y - planet.y);
      if (d < nearestD) {
        nearestD = d;
        nearest = planet;
      }
    }
    if (nearest && nearestD - nearest.radius > 420) {
      // Put the world up and to the left of the ship, clear of the minimap, with
      // the ship's engines lit and her nose on it.
      const ox = 340;
      const oy = 120;
      const len = Math.hypot(ox, oy);
      state.ship.x = nearest.x + ox;
      state.ship.y = nearest.y + oy;
      state.ship.vx = (-ox / len) * 220;
      state.ship.vy = (-oy / len) * 220;
      state.ship.angle = Math.atan2(state.ship.vy, state.ship.vx);
      state.thrusting = true;
    }
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'scan') {
    // Fly until the first world is scanned, then stage a scan in progress on the next.
    simulate(world, 60);
    const next = nearestUnscanned(state);
    if (next) {
      const angle = Math.atan2(state.ship.y - next.y, state.ship.x - next.x);
      const standOff = next.radius + SCAN.range * 0.55;
      state.ship.x = next.x + Math.cos(angle) * standOff;
      state.ship.y = next.y + Math.sin(angle) * standOff;
      state.ship.vx = 0;
      state.ship.vy = 0;
      state.scan = { planet: next, progress: 0.55 };
    }
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'survey') {
    simulate(world, SURVEY_SECONDS);
    // A finished run shows its end screen — the survey complete panel with the
    // run's credits, worlds scanned and score — over the sector it was won in.
    if (state.over) {
      return { screen: state.over === OVER_WIN ? SCREEN_WIN : SCREEN_OVER, best: world.score() };
    }
    return { screen: SCREEN_PLAY, best: world.score() };
  }
  for (let i = 0; i < TITLE_SECONDS / STEP; i += 1) {
    world.step(STEP, { ax: 0, ay: 0, scan: false, harvest: false, nav: null });
  }
  return { screen: SCREEN_TITLE, best: 0 };
}
