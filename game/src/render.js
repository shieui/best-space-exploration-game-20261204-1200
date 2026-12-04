// Farlight Survey's renderer: one canvas, a camera over the sector, and the HUD.
// The world is drawn in sector coordinates; the HUD, log, minimap and screens are
// drawn in screen coordinates on top. Nothing here changes the simulation.

import {
  FONT, FONT_MONO, MISSION_SECONDS, PALETTE, RESOURCES, SECTOR, SHIP, STATION,
  TARGET_CREDITS,
} from './config.js';
import { OVER_BREACH, OVER_STRANDED, OVER_TIMEOUT, OVER_WIN } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_WIN = 'win';

/** A deterministic 0..1 from a number, for surface detail that never changes. */
function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function formatClock(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let viewW = 0;
  let viewH = 0;
  let dpr = 1;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    if (w !== viewW || h !== viewH) {
      viewW = w;
      viewH = h;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
  }

  function cameraFor(state, screen, now) {
    // The title frames Halcyon Gate down in the lower left, clear of the title text.
    if (screen === SCREEN_TITLE) {
      return {
        x: STATION.x + 340 + Math.cos(now * 0.05) * 40,
        y: STATION.y - 120 + Math.sin(now * 0.04) * 30,
        scale: Math.min(viewW / 1280, viewH / 720),
      };
    }
    const scale = Math.min(viewW / 1280, viewH / 720);
    const halfW = viewW / scale / 2;
    const halfH = viewH / scale / 2;
    return {
      x: clamp(state.ship.x, halfW, SECTOR.width - halfW),
      y: clamp(state.ship.y, halfH, SECTOR.height - halfH),
      scale,
    };
  }

  function drawStars(state, camera, now) {
    for (const star of state.stars) {
      const parallax = 0.35 + star.layer * 0.25;
      const sx = (star.x - camera.x) * parallax * camera.scale + viewW / 2;
      const sy = (star.y - camera.y) * parallax * camera.scale + viewH / 2;
      if (sx < -4 || sx > viewW + 4 || sy < -4 || sy > viewH + 4) continue;
      const twinkle = 0.55 + 0.45 * Math.sin(now * 1.6 + star.twinkle);
      ctx.globalAlpha = twinkle * (0.35 + star.layer * 0.3);
      ctx.fillStyle = star.layer === 2 ? '#cfe4ff' : '#ffffff';
      ctx.fillRect(sx, sy, star.size * camera.scale, star.size * camera.scale);
    }
    ctx.globalAlpha = 1;
  }

  function drawNebulae(camera) {
    const blobs = [
      { fx: 0.2, fy: 0.25, r: 700, colour: 'rgba(38, 64, 120, 0.20)' },
      { fx: 0.75, fy: 0.2, r: 620, colour: 'rgba(96, 44, 128, 0.18)' },
      { fx: 0.55, fy: 0.8, r: 760, colour: 'rgba(24, 90, 110, 0.16)' },
      { fx: 0.12, fy: 0.8, r: 560, colour: 'rgba(120, 60, 40, 0.13)' },
    ];
    for (const blob of blobs) {
      const sx = (blob.fx * SECTOR.width - camera.x) * camera.scale + viewW / 2;
      const sy = (blob.fy * SECTOR.height - camera.y) * camera.scale + viewH / 2;
      const r = blob.r * camera.scale;
      const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      grad.addColorStop(0, blob.colour);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
    }
  }

  function drawPlanet(planet, now) {
    const glow = ctx.createRadialGradient(
      planet.x, planet.y, planet.radius * 0.7,
      planet.x, planet.y, planet.radius * 1.7,
    );
    glow.addColorStop(0, planet.colours[0] + '55');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(
      planet.x - planet.radius * 1.8, planet.y - planet.radius * 1.8,
      planet.radius * 3.6, planet.radius * 3.6,
    );

    if (planet.ring) {
      ctx.save();
      ctx.translate(planet.x, planet.y);
      ctx.rotate(planet.ringTilt);
      ctx.strokeStyle = 'rgba(210, 220, 240, 0.45)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(0, 0, planet.radius * 1.65, planet.radius * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const grad = ctx.createRadialGradient(
      planet.x - planet.radius * 0.35, planet.y - planet.radius * 0.4, planet.radius * 0.1,
      planet.x, planet.y, planet.radius,
    );
    grad.addColorStop(0, planet.colours[0]);
    grad.addColorStop(0.75, planet.colours[1]);
    grad.addColorStop(1, '#0a0d18');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(planet.x, planet.y, planet.radius, 0, Math.PI * 2);
    ctx.fill();

    // Surface detail: blotches fixed by the planet's seed.
    ctx.save();
    ctx.beginPath();
    ctx.arc(planet.x, planet.y, planet.radius, 0, Math.PI * 2);
    ctx.clip();
    for (let i = 0; i < 9; i += 1) {
      const a = hash(planet.seed + i * 3.1) * Math.PI * 2;
      const r = hash(planet.seed + i * 7.7) * planet.radius * 0.75;
      const bx = planet.x + Math.cos(a) * r;
      const by = planet.y + Math.sin(a) * r;
      const br = planet.radius * (0.12 + hash(planet.seed + i * 5.3) * 0.22);
      ctx.fillStyle = hash(planet.seed + i) > 0.5
        ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.ellipse(bx, by, br, br * 0.6, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Night side: a soft shadow on the far edge.
    const shade = ctx.createRadialGradient(
      planet.x + planet.radius * 0.5, planet.y + planet.radius * 0.5, planet.radius * 0.2,
      planet.x + planet.radius * 0.4, planet.y + planet.radius * 0.4, planet.radius * 1.25,
    );
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(planet.x, planet.y, planet.radius, 0, Math.PI * 2);
    ctx.fill();

    // Label: name always, what it holds once scanned.
    ctx.font = `600 15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = planet.scanned ? PALETTE.text : PALETTE.muted;
    ctx.fillText(planet.name, planet.x, planet.y - planet.radius - 26);
    ctx.font = `13px ${FONT_MONO}`;
    if (planet.scanned) {
      const res = RESOURCES[planet.resource];
      ctx.fillStyle = PALETTE.credit;
      ctx.fillText(`${res.name} ×${planet.richness}${planet.harvested ? ' · mined' : ''}`, planet.x, planet.y - planet.radius - 8);
    } else {
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText('unscanned', planet.x, planet.y - planet.radius - 8);
    }
    void now;
  }

  function drawStation(now) {
    const { x, y, radius } = STATION;
    const glow = ctx.createRadialGradient(x, y, radius * 0.5, x, y, radius * 2.4);
    glow.addColorStop(0, 'rgba(127, 212, 255, 0.22)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - radius * 2.5, y - radius * 2.5, radius * 5, radius * 5);

    ctx.strokeStyle = PALETTE.station;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#5a6b85';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.62, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2 + now * 0.05;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * radius * 0.62, y + Math.sin(a) * radius * 0.62);
      ctx.lineTo(x + Math.cos(a) * radius, y + Math.sin(a) * radius);
      ctx.stroke();
    }
    // Docking lights blink in turn.
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      const on = Math.sin(now * 2.4 + i * 1.1) > 0;
      ctx.fillStyle = on ? PALETTE.stationGlow : '#33415c';
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * radius, y + Math.sin(a) * radius, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.station;
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = `600 15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.fillText('HALCYON GATE', x, y - radius - 26);
    ctx.font = `13px ${FONT_MONO}`;
    ctx.fillStyle = PALETTE.stationGlow;
    ctx.fillText('dock · sell · refuel · repair', x, y - radius - 8);
  }

  function drawAsteroid(rock) {
    ctx.save();
    ctx.translate(rock.x, rock.y);
    ctx.rotate(rock.rot);
    ctx.fillStyle = '#6b6f7d';
    ctx.strokeStyle = '#3d4150';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const points = 9;
    for (let i = 0; i < points; i += 1) {
      const a = (i / points) * Math.PI * 2;
      const r = rock.radius * (0.72 + hash(rock.crag + i * 2.7) * 0.5);
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.arc(-rock.radius * 0.25, -rock.radius * 0.3, rock.radius * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawShip(state, now) {
    const ship = state.ship;
    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ship.angle);
    if (state.thrusting) {
      const flicker = 8 + hash(Math.floor(now * 30)) * 10;
      const flame = ctx.createLinearGradient(-12, 0, -30 - flicker, 0);
      flame.addColorStop(0, '#ffe08a');
      flame.addColorStop(0.5, PALETTE.thrust);
      flame.addColorStop(1, 'rgba(255,80,40,0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-12, 5);
      ctx.lineTo(-30 - flicker, 0);
      ctx.lineTo(-12, -5);
      ctx.closePath();
      ctx.fill();
    }
    // The Kestrel: a dart hull, swept wings, a sensor dish on her back.
    ctx.fillStyle = PALETTE.ship;
    ctx.strokeStyle = '#8a6a1f';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(-6, -7);
    ctx.lineTo(-14, -16);
    ctx.lineTo(-10, -4);
    ctx.lineTo(-14, 0);
    ctx.lineTo(-10, 4);
    ctx.lineTo(-14, 16);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7fd4ff';
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(2, -3.5);
    ctx.lineTo(2, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = PALETTE.shipDark;
    ctx.beginPath();
    ctx.arc(-2, 0, 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Waypoint: a pulsing diamond where the click landed.
    if (state.navTarget) {
      const pulse = 1 + 0.15 * Math.sin(now * 5);
      ctx.save();
      ctx.translate(state.navTarget.x, state.navTarget.y);
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = PALETTE.scanRing;
      ctx.lineWidth = 2;
      ctx.strokeRect(-7 * pulse, -7 * pulse, 14 * pulse, 14 * pulse);
      ctx.restore();
      ctx.setLineDash([6, 8]);
      ctx.strokeStyle = 'rgba(127, 255, 212, 0.35)';
      ctx.beginPath();
      ctx.moveTo(ship.x, ship.y);
      ctx.lineTo(state.navTarget.x, state.navTarget.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function drawScanEffects(state, now) {
    if (state.scan) {
      const planet = state.scan.planet;
      const radius = planet.radius + 16 + state.scan.progress * 26;
      ctx.strokeStyle = PALETTE.scanRing;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(planet.x, planet.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([4, 10]);
      ctx.beginPath();
      ctx.arc(planet.x, planet.y, radius + 10, now * 0.6, now * 0.6 + Math.PI * 1.5);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      // Progress arc around the ship.
      ctx.strokeStyle = PALETTE.scanRing;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(state.ship.x, state.ship.y, 30, -Math.PI / 2, -Math.PI / 2 + state.scan.progress * Math.PI * 2);
      ctx.stroke();
      ctx.font = `600 14px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.scanRing;
      ctx.fillText(`SCANNING ${planet.name}… ${Math.round(state.scan.progress * 100)}%`, state.ship.x, state.ship.y - 42);
    }
    if (state.harvest) {
      const planet = state.harvest.planet;
      ctx.strokeStyle = PALETTE.credit;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(state.ship.x, state.ship.y, 30, -Math.PI / 2, -Math.PI / 2 + state.harvest.progress * Math.PI * 2);
      ctx.stroke();
      ctx.font = `600 14px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.credit;
      ctx.fillText(`COLLECTING… ${Math.round(state.harvest.progress * 100)}%`, state.ship.x, state.ship.y - 42);
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(state.ship.x, state.ship.y);
      ctx.lineTo(planet.x, planet.y);
      ctx.stroke();
    }
  }

  function bar(x, y, width, height, fraction, colour, label, valueText) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(x, y, width, height);
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, width * clamp(fraction, 0, 1), height);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, width, height);
    ctx.font = `600 12px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(label, x, y - 5);
    ctx.textAlign = 'right';
    ctx.fillText(valueText, x + width, y - 5);
  }

  function drawHud(state, now) {
    const pad = 14;
    const ship = state.ship;
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(0, 0, viewW, 64);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.beginPath();
    ctx.moveTo(0, 64.5);
    ctx.lineTo(viewW, 64.5);
    ctx.stroke();

    const fuelLow = ship.fuel < 20;
    bar(pad, 30, 170, 12, ship.fuel / SHIP.fuelMax,
      fuelLow && Math.sin(now * 6) > 0 ? PALETTE.fuelLow : PALETTE.fuel, 'FUEL',
      `${Math.round(ship.fuel)} / ${SHIP.fuelMax}`);
    const hullLow = ship.hull < 30;
    bar(pad + 190, 30, 150, 12, ship.hull / SHIP.hullMax,
      hullLow ? PALETTE.hullLow : PALETTE.hull, 'HULL', `${Math.round(ship.hull)}%`);
    const cargoUsed = state.cargo.ore + state.cargo.ice + state.cargo.gas + state.cargo.relic;
    bar(pad + 360, 30, 150, 12, cargoUsed / SHIP.cargoMax, PALETTE.credit, 'CARGO',
      `${cargoUsed} / ${SHIP.cargoMax}`);

    ctx.textAlign = 'left';
    ctx.font = `600 17px ${FONT_MONO}`;
    ctx.fillStyle = PALETTE.credit;
    ctx.fillText(`◈ ${state.credits} cr`, pad + 530, 42);
    ctx.font = `13px ${FONT_MONO}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`banked ${state.earned} / ${TARGET_CREDITS}`, pad + 530, 58);

    ctx.textAlign = 'right';
    ctx.font = `600 22px ${FONT_MONO}`;
    ctx.fillStyle = state.timeLeft < 60 ? PALETTE.danger : PALETTE.text;
    ctx.fillText(formatClock(state.timeLeft), viewW - pad, 40);
    ctx.font = `12px ${FONT_MONO}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('WINDOW', viewW - pad, 58);
    ctx.textAlign = 'left';

    drawMinimap(state);
    drawLog(state);
    drawHints(state);
  }

  function drawMinimap(state) {
    const w = 216;
    const h = 150;
    const x = viewW - w - 14;
    const y = 78;
    const sx = w / SECTOR.width;
    const sy = h / SECTOR.height;
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    ctx.font = `600 11px ${FONT_MONO}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.textAlign = 'left';
    ctx.fillText('FARLIGHT SECTOR', x + 8, y + 15);
    for (const planet of state.planets) {
      ctx.fillStyle = planet.scanned ? planet.colours[0] : '#5a6b85';
      ctx.beginPath();
      ctx.arc(x + planet.x * sx, y + planet.y * sy, planet.scanned ? 4 : 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.stationGlow;
    ctx.fillRect(x + STATION.x * sx - 3, y + STATION.y * sy - 3, 6, 6);
    ctx.fillStyle = PALETTE.ship;
    ctx.beginPath();
    ctx.arc(x + state.ship.x * sx, y + state.ship.y * sy, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PALETTE.ship;
    ctx.beginPath();
    ctx.arc(x + state.ship.x * sx, y + state.ship.y * sy, 8, 0, Math.PI * 2);
    ctx.stroke();
  }

  const LOG_COLOURS = {
    log: PALETTE.muted, scan: PALETTE.logScan, find: PALETTE.logFind,
    warn: PALETTE.logWarn, bad: PALETTE.logBad,
  };

  /** Shorten `text` with an ellipsis until it fits `maxWidth` in the current font. */
  function fitText(text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let low = 0;
    let high = text.length;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (ctx.measureText(`${text.slice(0, mid)}…`).width <= maxWidth) low = mid;
      else high = mid - 1;
    }
    return `${text.slice(0, low)}…`;
  }

  function drawLog(state) {
    const entries = state.log.slice(-6);
    const w = 470;
    const rowH = 21;
    const h = 30 + entries.length * rowH;
    const x = 14;
    const y = viewH - h - 14;
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    ctx.font = `600 12px ${FONT_MONO}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.textAlign = 'left';
    ctx.fillText('SHIP’S LOG', x + 10, y + 19);
    ctx.font = `13px ${FONT}`;
    entries.forEach((entry, i) => {
      ctx.fillStyle = LOG_COLOURS[entry.kind] || PALETTE.text;
      ctx.fillText(fitText(`› ${entry.text}`, w - 20), x + 10, y + 19 + (i + 1) * rowH);
    });
  }

  function drawHints(state) {
    // Under the top bar, clear of the log panel and the minimap.
    ctx.font = `12px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(238, 242, 248, 0.75)';
    const nearStation = Math.hypot(state.ship.x - STATION.x, state.ship.y - STATION.y) - STATION.radius <= STATION.dockReach + 30;
    const hint = nearStation
      ? 'Hold F to dock at Halcyon Gate — sell cargo, refuel, repair'
      : 'WASD / arrows thrust · hold E to scan · hold F to collect · click to set a course · P pause · M mute';
    ctx.fillText(hint, viewW / 2, 82);
  }

  function overlayPanel(title, lines, accent, footer) {
    ctx.fillStyle = 'rgba(3, 5, 12, 0.72)';
    ctx.fillRect(0, 0, viewW, viewH);
    const w = 640;
    const h = 150 + lines.length * 30;
    const x = (viewW - w) / 2;
    const y = (viewH - h) / 2;
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    ctx.textAlign = 'center';
    ctx.font = `700 34px ${FONT}`;
    ctx.fillStyle = accent;
    ctx.fillText(title, viewW / 2, y + 62);
    ctx.font = `16px ${FONT}`;
    ctx.fillStyle = PALETTE.text;
    lines.forEach((line, i) => {
      ctx.fillText(line, viewW / 2, y + 108 + i * 30);
    });
    ctx.font = `600 15px ${FONT_MONO}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(footer, viewW / 2, y + h - 24);
    ctx.textAlign = 'left';
  }

  function drawTitle(state, best) {
    ctx.fillStyle = 'rgba(3, 5, 12, 0.45)';
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.textAlign = 'center';
    ctx.font = `700 64px ${FONT}`;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText('FARLIGHT SURVEY', viewW / 2, viewH * 0.26);
    ctx.font = `20px ${FONT}`;
    ctx.fillStyle = PALETTE.stationGlow;
    ctx.fillText('Pilot the survey ship Kestrel across a living sector — scan worlds,', viewW / 2, viewH * 0.26 + 44);
    ctx.fillText('mine what they hold, and bank 400 credits before the window closes.', viewW / 2, viewH * 0.26 + 74);
    ctx.font = `15px ${FONT_MONO}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('WASD / ARROWS thrust      E scan      F collect / dock      CLICK set a course', viewW / 2, viewH * 0.26 + 122);
    ctx.fillText('Fuel burns when you thrust. Rocks hurt. The far worlds pay best.', viewW / 2, viewH * 0.26 + 148);
    if (best > 0) {
      ctx.fillStyle = PALETTE.credit;
      ctx.fillText(`Best survey so far: ${best} points`, viewW / 2, viewH * 0.26 + 186);
    }
    ctx.font = `700 22px ${FONT}`;
    ctx.fillStyle = PALETTE.scanRing;
    ctx.fillText('— CLICK OR PRESS SPACE TO LAUNCH —', viewW / 2, viewH * 0.26 + 236);
    ctx.textAlign = 'left';
  }

  function drawOver(state, best) {
    const scanned = state.planets.filter((p) => p.scanned).length;
    const titles = {
      [OVER_WIN]: 'SURVEY COMPLETE',
      [OVER_STRANDED]: 'STRANDED',
      [OVER_BREACH]: 'HULL BREACH',
      [OVER_TIMEOUT]: 'WINDOW CLOSED',
    };
    const accents = {
      [OVER_WIN]: PALETTE.scanRing,
      [OVER_STRANDED]: PALETTE.danger,
      [OVER_BREACH]: PALETTE.danger,
      [OVER_TIMEOUT]: PALETTE.logWarn,
    };
    const lines = [
      `Credits banked: ${state.earned} / ${TARGET_CREDITS}    Worlds scanned: ${scanned} / ${state.planets.length}`,
      `Score: ${state.earned + scanned * 10} points${best > 0 ? `    Best: ${best}` : ''}`,
    ];
    overlayPanel(titles[state.over] || 'SURVEY OVER', lines, accents[state.over] || PALETTE.text,
      'PRESS SPACE TO SURVEY AGAIN');
  }

  /** Paint one frame. `screen` is one of the SCREEN_* constants; `now` is seconds. */
  function draw(state, screen, best, now) {
    resize();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, viewW, viewH);
    const camera = cameraFor(state, screen, now);

    // Sky first, in screen space: nebulae and the parallax starfield.
    drawNebulae(camera);
    drawStars(state, camera, now);

    ctx.save();
    ctx.translate(viewW / 2, viewH / 2);
    ctx.scale(camera.scale, camera.scale);
    ctx.translate(-camera.x, -camera.y);
    for (const planet of state.planets) drawPlanet(planet, now);
    drawStation(now);
    for (const rock of state.asteroids) drawAsteroid(rock);
    drawShip(state, now);
    drawScanEffects(state, now);
    ctx.restore();

    if (screen === SCREEN_TITLE) {
      drawTitle(state, best);
      return;
    }
    drawHud(state, now);
    if (screen === SCREEN_PAUSED) {
      overlayPanel('PAUSED', ['The Kestrel holds position. The sector waits.'], PALETTE.muted,
        'PRESS P OR SPACE TO RESUME');
    } else if (screen === SCREEN_OVER || screen === SCREEN_WIN) {
      drawOver(state, best);
    }
  }

  /** Convert a screen point (CSS pixels) to sector coordinates, for click-to-navigate. */
  function toWorld(state, sx, sy) {
    resize();
    const scale = Math.min(viewW / 1280, viewH / 720);
    const halfW = viewW / scale / 2;
    const halfH = viewH / scale / 2;
    const cx = clamp(state.ship.x, halfW, SECTOR.width - halfW);
    const cy = clamp(state.ship.y, halfH, SECTOR.height - halfH);
    return { x: cx + (sx - viewW / 2) / scale, y: cy + (sy - viewH / 2) / scale };
  }

  return { draw, toWorld };
}
