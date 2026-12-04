// Farlight Survey's world: one procedurally placed sector, the ship's drift and
// thrust, and the survey loop — scan a body to reveal it, collect what it holds,
// sell the cargo at Halcyon Gate, and bank enough credits before the window closes.

import {
  ASTEROIDS, HARVEST, MISSION_SECONDS, PLANETS, PLANET_FLAVOURS, PLANET_NAMES,
  RESOURCES, SCAN, SECTOR, SHIP, STATION, TARGET_CREDITS,
} from './config.js';
import { createRandom } from './random.js';

export const EVENT_SCAN = 1;
export const EVENT_HARVEST = 2;
export const EVENT_DOCK = 4;
export const EVENT_HIT = 8;
export const EVENT_OVER = 16;

export const OVER_WIN = 'win';
export const OVER_STRANDED = 'stranded';
export const OVER_BREACH = 'breach';
export const OVER_TIMEOUT = 'timeout';

/** Body colours per resource, so a planet's look says what it holds. */
const BODY_COLOURS = {
  ore: [['#b4552d', '#7a2f16'], ['#c98a4b', '#8a5a24'], ['#a34d33', '#5e2413']],
  ice: [['#bfe3f5', '#5f9cc4'], ['#d8ecf7', '#7fb6d9'], ['#a8d8ea', '#4f8fb5']],
  gas: [['#b78ae0', '#5b2d8f'], ['#7fd4c0', '#2d7a68'], ['#e08ab8', '#8f2d63']],
  relic: [['#3a3f52', '#171a26']],
};

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Lay out one sector from `random`: the station, nine planets, the rocks, the stars. */
function generateSector(random) {
  const names = [...PLANET_NAMES];
  for (let i = names.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random.next() * (i + 1));
    [names[i], names[j]] = [names[j], names[i]];
  }
  const kinds = ['ore', 'ore', 'ice', 'ice', 'gas', 'gas', 'ore', 'ice', 'gas'];
  for (let i = kinds.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random.next() * (i + 1));
    [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
  }
  kinds[random.int(0, kinds.length - 1)] = 'relic';

  const planets = [];
  let guard = 0;
  while (planets.length < PLANETS && guard < 4000) {
    guard += 1;
    const x = random.range(420, SECTOR.width - 420);
    const y = random.range(420, SECTOR.height - 420);
    if (distance(x, y, STATION.x, STATION.y) < 560) continue;
    if (planets.some((p) => distance(x, y, p.x, p.y) < 560)) continue;
    const kind = kinds[planets.length];
    const colours = random.pick(BODY_COLOURS[kind]);
    planets.push({
      id: planets.length,
      name: `${names[planets.length]}-${planets.length + 1}`,
      x, y,
      radius: random.range(52, 96),
      resource: kind,
      richness: kind === 'relic' ? random.int(1, 2) : random.int(2, 4),
      flavour: random.pick(PLANET_FLAVOURS[kind]),
      colours,
      ring: random.next() < 0.35,
      ringTilt: random.range(-0.5, 0.5),
      scanned: false,
      harvested: false,
      seed: random.next() * 1000,
    });
  }

  const asteroids = [];
  guard = 0;
  while (asteroids.length < ASTEROIDS && guard < 4000) {
    guard += 1;
    const x = random.range(120, SECTOR.width - 120);
    const y = random.range(120, SECTOR.height - 120);
    if (distance(x, y, STATION.x, STATION.y) < 320) continue;
    if (planets.some((p) => distance(x, y, p.x, p.y) < p.radius + 160)) continue;
    if (asteroids.some((a) => distance(x, y, a.x, a.y) < 130)) continue;
    const angle = random.angle();
    const speed = random.range(6, 22);
    asteroids.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: random.range(11, 26),
      rot: random.angle(),
      spin: random.range(-0.4, 0.4),
      crag: random.next() * 1000,
    });
  }

  const stars = [];
  for (let layer = 0; layer < 3; layer += 1) {
    const count = layer === 0 ? 150 : layer === 1 ? 110 : 70;
    for (let i = 0; i < count; i += 1) {
      stars.push({
        x: random.range(0, SECTOR.width),
        y: random.range(0, SECTOR.height),
        layer,
        size: random.range(0.6, 1.4 + layer * 0.7),
        twinkle: random.next() * Math.PI * 2,
      });
    }
  }
  return { planets, asteroids, stars };
}

/** Build a fresh world from `seed`; reset() rebuilds it from the same seed. */
export function createWorld(seed) {
  const state = {
    seed,
    ship: { x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2, fuel: 0, hull: 0 },
    cargo: { ore: 0, ice: 0, gas: 0, relic: 0 },
    credits: 0,
    earned: 0,
    timeLeft: MISSION_SECONDS,
    planets: [],
    asteroids: [],
    stars: [],
    log: [],
    scan: null,
    harvest: null,
    navTarget: null,
    thrusting: false,
    over: null,
    hitCooldown: 0,
    dockCooldown: 0,
    strandedTimer: 0,
    elapsed: 0,
  };

  function log(kind, text) {
    state.log.push({ kind, text });
    if (state.log.length > 40) state.log.shift();
  }

  function cargoUsed() {
    return state.cargo.ore + state.cargo.ice + state.cargo.gas + state.cargo.relic;
  }

  function cargoValue() {
    return Object.entries(state.cargo).reduce(
      (sum, [kind, count]) => sum + count * RESOURCES[kind].price, 0,
    );
  }

  function reset() {
    const random = createRandom(seed);
    const sector = generateSector(random);
    state.planets = sector.planets;
    state.asteroids = sector.asteroids;
    state.stars = sector.stars;
    state.ship = {
      x: STATION.x + 150, y: STATION.y + 120, vx: 0, vy: 0,
      angle: -Math.PI / 2, fuel: SHIP.fuelMax, hull: SHIP.hullMax,
    };
    state.cargo = { ore: 0, ice: 0, gas: 0, relic: 0 };
    state.credits = 0;
    state.earned = 0;
    state.timeLeft = MISSION_SECONDS;
    state.log = [];
    state.scan = null;
    state.harvest = null;
    state.navTarget = null;
    state.thrusting = false;
    state.over = null;
    state.hitCooldown = 0;
    state.dockCooldown = 0;
    state.strandedTimer = 0;
    state.elapsed = 0;
    log('log', 'Survey window open. 8 minutes. Bank 400 credits to complete the survey.');
    log('log', 'Halcyon Gate is home: dock there to sell cargo, refuel and repair.');
  }

  function nearestPlanet(x, y) {
    let best = null;
    let bestD = Infinity;
    for (const planet of state.planets) {
      const d = distance(x, y, planet.x, planet.y) - planet.radius;
      if (d < bestD) {
        bestD = d;
        best = planet;
      }
    }
    return { planet: best, gap: bestD };
  }

  /**
   * Advance the world one fixed step. `ctrl` carries the pilot's intent:
   * ax/ay thrust (-1..1 each), scan (holding the scanner), harvest (the action key),
   * and nav, a clicked waypoint the ship steers toward on its own.
   */
  function step(dt, ctrl) {
    if (state.over) return 0;
    let events = 0;
    const ship = state.ship;
    state.elapsed += dt;
    state.timeLeft -= dt;
    state.hitCooldown = Math.max(0, state.hitCooldown - dt);
    state.dockCooldown = Math.max(0, state.dockCooldown - dt);

    // Thrust: the keys, or the waypoint autopilot when the keys are quiet.
    let ax = ctrl.ax ?? 0;
    let ay = ctrl.ay ?? 0;
    if ((ax === 0 && ay === 0) && ctrl.nav) {
      const dx = ctrl.nav.x - ship.x;
      const dy = ctrl.nav.y - ship.y;
      const d = Math.hypot(dx, dy);
      if (d > 24) {
        const want = Math.min(SHIP.maxSpeed * 0.8, d * 0.9);
        const dvx = (dx / d) * want - ship.vx;
        const dvy = (dy / d) * want - ship.vy;
        const mag = Math.hypot(dvx, dvy);
        if (mag > 1) {
          ax = dvx / mag;
          ay = dvy / mag;
        }
      } else {
        state.navTarget = null;
      }
    }
    const thrustMag = Math.hypot(ax, ay);
    state.thrusting = false;
    if (thrustMag > 0.01 && ship.fuel > 0) {
      const nx = ax / Math.max(1, thrustMag);
      const ny = ay / Math.max(1, thrustMag);
      ship.vx += nx * SHIP.thrust * dt;
      ship.vy += ny * SHIP.thrust * dt;
      ship.fuel = Math.max(0, ship.fuel - SHIP.fuelBurn * Math.min(1, thrustMag) * dt);
      state.thrusting = true;
    }

    // Drift: a little drag, a speed cap, then move.
    const drag = Math.exp(-SHIP.drag * dt);
    ship.vx *= drag;
    ship.vy *= drag;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    ship.x = Math.max(40, Math.min(SECTOR.width - 40, ship.x));
    ship.y = Math.max(40, Math.min(SECTOR.height - 40, ship.y));

    // Face where the ship is going, turning smoothly.
    if (speed > 24) {
      const target = Math.atan2(ship.vy, ship.vx);
      let diff = target - ship.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      ship.angle += Math.max(-SHIP.turnRate * dt, Math.min(SHIP.turnRate * dt, diff));
    }

    // Rocks drift and bounce off the sector's edge.
    for (const rock of state.asteroids) {
      rock.x += rock.vx * dt;
      rock.y += rock.vy * dt;
      rock.rot += rock.spin * dt;
      if (rock.x < 60 || rock.x > SECTOR.width - 60) rock.vx *= -1;
      if (rock.y < 60 || rock.y > SECTOR.height - 60) rock.vy *= -1;
      rock.x = Math.max(60, Math.min(SECTOR.width - 60, rock.x));
      rock.y = Math.max(60, Math.min(SECTOR.height - 60, rock.y));
    }

    // Planets are solid: push the ship out and bleed its speed.
    for (const planet of state.planets) {
      const d = distance(ship.x, ship.y, planet.x, planet.y);
      const min = planet.radius + SHIP.radius;
      if (d < min && d > 0.01) {
        const nx = (ship.x - planet.x) / d;
        const ny = (ship.y - planet.y) / d;
        ship.x = planet.x + nx * min;
        ship.y = planet.y + ny * min;
        const into = ship.vx * nx + ship.vy * ny;
        if (into < 0) {
          ship.vx -= into * nx * 1.4;
          ship.vy -= into * ny * 1.4;
        }
      }
    }

    // Rocks hurt: a hit costs hull and knocks the ship away.
    if (state.hitCooldown <= 0) {
      for (const rock of state.asteroids) {
        const d = distance(ship.x, ship.y, rock.x, rock.y);
        if (d < rock.radius + SHIP.radius) {
          const damage = 8 + Math.floor(rock.radius / 3);
          ship.hull = Math.max(0, ship.hull - damage);
          const nx = (ship.x - rock.x) / Math.max(1, d);
          const ny = (ship.y - rock.y) / Math.max(1, d);
          ship.vx = nx * 260;
          ship.vy = ny * 260;
          state.hitCooldown = 1;
          events |= EVENT_HIT;
          log('bad', `Hull strike on a rock — ${damage} damage. Hull ${Math.round(ship.hull)}%.`);
          break;
        }
      }
    }

    // Scanning: hold the scanner near an unscanned body until it answers.
    const near = nearestPlanet(ship.x, ship.y);
    if (ctrl.scan && near.planet && !near.planet.scanned && near.gap <= SCAN.range) {
      if (!state.scan || state.scan.planet !== near.planet) {
        state.scan = { planet: near.planet, progress: 0 };
      }
      state.scan.progress += dt / SCAN.seconds;
      if (state.scan.progress >= 1) {
        const planet = near.planet;
        planet.scanned = true;
        state.scan = null;
        events |= EVENT_SCAN;
        const res = RESOURCES[planet.resource];
        log('scan', `SCAN ${planet.name}: ${res.name} ×${planet.richness} — ${planet.flavour}`);
      }
    } else {
      state.scan = null;
    }

    // Collecting: slow and close beside a scanned body, hold the action key.
    if (ctrl.harvest && near.planet && near.planet.scanned && !near.planet.harvested
      && near.gap <= HARVEST.reach && speed < HARVEST.maxSpeed) {
      if (!state.harvest || state.harvest.planet !== near.planet) {
        state.harvest = { planet: near.planet, progress: 0 };
      }
      state.harvest.progress += dt / HARVEST.seconds;
      if (state.harvest.progress >= 1) {
        const planet = near.planet;
        const space = SHIP.cargoMax - cargoUsed();
        const taken = Math.min(planet.richness, space);
        if (taken > 0) {
          state.cargo[planet.resource] += taken;
          planet.harvested = true;
          state.harvest = null;
          events |= EVENT_HARVEST;
          const res = RESOURCES[planet.resource];
          log('find', `COLLECTED ${taken} ${res.unit} ${res.name} from ${planet.name}. Cargo ${cargoUsed()}/${SHIP.cargoMax}.`);
        } else {
          state.harvest = null;
          log('warn', 'Cargo hold is full — dock at Halcyon Gate to sell.');
        }
      }
    } else {
      state.harvest = null;
    }

    // Docking: slow beside Halcyon Gate, hold the action key to trade. The Gate
    // refuels its survey ships free of charge — it takes its cut when you sell —
    // so a pilot can never be stranded at home; repairs still cost credits. When
    // there is nothing to trade, no dock happens and the log stays quiet.
    const gateD = distance(ship.x, ship.y, STATION.x, STATION.y) - STATION.radius;
    if (ctrl.harvest && gateD <= STATION.dockReach && speed < STATION.dockMaxSpeed && state.dockCooldown <= 0) {
      const value = cargoValue();
      const sold = cargoUsed();
      const fuelNeed = SHIP.fuelMax - ship.fuel;
      const hullNeed = SHIP.hullMax - ship.hull;
      const canRepair = hullNeed > 0.5 && state.credits >= STATION.repairPrice;
      if (sold > 0 || fuelNeed > 0.5 || canRepair) {
        let note = '';
        if (sold > 0) {
          state.credits += value;
          state.earned += value;
          state.cargo = { ore: 0, ice: 0, gas: 0, relic: 0 };
          note += `Sold ${sold} cargo for ${value} cr. `;
        }
        if (fuelNeed > 0.5) {
          ship.fuel = SHIP.fuelMax;
          note += `Refuelled ${Math.round(fuelNeed)} fuel (on the house). `;
        }
        if (canRepair) {
          const hullFixed = Math.min(hullNeed, Math.floor(state.credits / STATION.repairPrice));
          if (hullFixed > 0) {
            state.credits -= Math.ceil(hullFixed * STATION.repairPrice);
            ship.hull += hullFixed;
            note += `Hull patched ${Math.round(hullFixed)}%. `;
          }
        }
        state.dockCooldown = 1.5;
        events |= EVENT_DOCK;
        log('find', `DOCKED at Halcyon Gate. ${note}Credits ${state.credits}.`);
      }
    }

    // Stranded: out of fuel, far from home, drifting.
    if (ship.fuel <= 0 && gateD > STATION.dockReach + 40) {
      state.strandedTimer += dt;
      if (state.strandedTimer > 6) {
        state.over = OVER_STRANDED;
        events |= EVENT_OVER;
        log('bad', 'Fuel exhausted, drifting cold. The survey ends here.');
      }
    } else {
      state.strandedTimer = 0;
    }

    if (ship.hull <= 0) {
      state.over = OVER_BREACH;
      events |= EVENT_OVER;
      log('bad', 'Hull breach. The Kestrel is lost.');
    }
    if (state.earned >= TARGET_CREDITS) {
      state.over = OVER_WIN;
      events |= EVENT_OVER;
      log('find', `Survey complete — ${state.earned} credits banked. Halcyon Gate salutes you.`);
    }
    if (state.timeLeft <= 0 && !state.over) {
      state.over = OVER_TIMEOUT;
      events |= EVENT_OVER;
      log('warn', 'Survey window closed.');
    }
    return events;
  }

  /** Credits banked plus ten per world scanned: the run's score. */
  function score() {
    const scanned = state.planets.filter((p) => p.scanned).length;
    return state.earned + scanned * 10;
  }

  reset();
  return { state, reset, step, score, cargoUsed, cargoValue, log };
}
