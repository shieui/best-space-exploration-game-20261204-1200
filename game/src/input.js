// Keyboard and mouse, read once a frame: thrust keys, the scanner, the action
// key, and a click that sets a waypoint the ship steers toward on its own.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

const THRUST_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

/** Wire the canvas and the window; read the result with direction() and takeActions(). */
export function createInput(canvas, onWaypoint) {
  const held = new Set();
  let actions = 0;
  let click = null;

  function keyDown(event) {
    if (event.repeat) return;
    held.add(event.code);
    if (event.code === 'Space' || event.code === 'Enter') {
      actions |= ACTION_CONFIRM;
      event.preventDefault();
    } else if (event.code === 'KeyP' || event.code === 'Escape') {
      actions |= ACTION_PAUSE;
    } else if (event.code === 'KeyM') {
      actions |= ACTION_MUTE;
    }
    if (THRUST_KEYS[event.code] || event.code === 'KeyE' || event.code === 'KeyF') {
      event.preventDefault();
    }
  }

  function keyUp(event) {
    held.delete(event.code);
  }

  function blur() {
    held.clear();
  }

  function pointerDown(event) {
    click = { x: event.clientX, y: event.clientY };
    actions |= ACTION_CONFIRM;
  }

  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  window.addEventListener('blur', blur);
  canvas.addEventListener('pointerdown', pointerDown);

  /** Thrust from the keys: -1..1 on each axis, normalised. */
  function direction() {
    let x = 0;
    let y = 0;
    for (const code of held) {
      const pair = THRUST_KEYS[code];
      if (pair) {
        x += pair[0];
        y += pair[1];
      }
    }
    const mag = Math.hypot(x, y);
    if (mag > 1) {
      x /= mag;
      y /= mag;
    }
    return { x, y };
  }

  /** True while the scanner key is held. */
  function scanning() {
    return held.has('KeyE');
  }

  /** True while the action key is held. */
  function acting() {
    return held.has('KeyF');
  }

  /** One-shot actions since the last call; also hands the click to its owner. */
  function takeActions() {
    const taken = actions;
    actions = 0;
    if (click) {
      const point = click;
      click = null;
      if (onWaypoint) onWaypoint(point);
    }
    return taken;
  }

  return { direction, scanning, acting, takeActions };
}
