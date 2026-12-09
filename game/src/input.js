// Keyboard and pointer input. Held keys give a steering direction plus sprint; one-shot
// presses (pass, shoot release is tracked by hold time, pause, confirm) are queued as flags
// and taken once by the loop, so a press between two frames is never lost or counted twice.

export const PRESS_PASS = 1;
export const PRESS_CONFIRM = 2;
export const PRESS_PAUSE = 4;
export const PRESS_SWITCH = 8;
export const PRESS_SPECIAL = 16;
export const PRESS_DIFF1 = 32;
export const PRESS_DIFF2 = 64;
export const PRESS_DIFF3 = 128;
export const PRESS_TUTORIAL = 256;
export const PRESS_LEFT = 512;
export const PRESS_RIGHT = 1024;
export const PRESS_UP = 2048;
export const PRESS_DOWN = 4096;
export const PRESS_LOB = 8192;

const PASS_KEYS = new Set(['KeyX', 'KeyJ']);
const SPECIAL_KEYS = new Set(['KeyE', 'KeyL']);
const SWITCH_KEYS = new Set(['KeyQ', 'KeyC']);
const LOB_KEYS = new Set(['KeyK']);
const CONFIRM_KEYS = new Set(['Enter', 'Space']);
const PAUSE_KEYS = new Set(['KeyP', 'Escape']);

/**
 * Create the input state bound to a window. `read()` returns the held steering state;
 * `takePresses()` drains the one-shot flags queued since the last call.
 */
export function createInput(target) {
  const held = new Set();
  let presses = 0;
  let shootHeld = false;
  let pointer = null;

  function onKeyDown(event) {
    if (event.repeat) return;
    held.add(event.code);
    if (PASS_KEYS.has(event.code)) presses |= PRESS_PASS;
    if (LOB_KEYS.has(event.code)) presses |= PRESS_LOB;
    if (SPECIAL_KEYS.has(event.code)) presses |= PRESS_SPECIAL;
    if (SWITCH_KEYS.has(event.code)) presses |= PRESS_SWITCH;
    if (CONFIRM_KEYS.has(event.code)) presses |= PRESS_CONFIRM;
    if (PAUSE_KEYS.has(event.code)) presses |= PRESS_PAUSE;
    if (event.code === 'Digit1') presses |= PRESS_DIFF1;
    if (event.code === 'Digit2') presses |= PRESS_DIFF2;
    if (event.code === 'Digit3') presses |= PRESS_DIFF3;
    if (event.code === 'KeyT') presses |= PRESS_TUTORIAL;
    if (event.code === 'ArrowLeft' || event.code === 'KeyA') presses |= PRESS_LEFT;
    if (event.code === 'ArrowRight' || event.code === 'KeyD') presses |= PRESS_RIGHT;
    if (event.code === 'ArrowUp' || event.code === 'KeyW') presses |= PRESS_UP;
    if (event.code === 'ArrowDown' || event.code === 'KeyS') presses |= PRESS_DOWN;
    if (event.code === 'Space') shootHeld = true;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  }
  function onKeyUp(event) {
    held.delete(event.code);
    if (event.code === 'Space') shootHeld = false;
  }
  function onPointer(event) {
    const rect = target.getBoundingClientRect ? null : null;
    pointer = { x: event.clientX, y: event.clientY, rect };
  }
  function onPointerDown(event) {
    // Taps on the touch controls or the rotate overlay are button presses, not
    // a global "confirm": without this guard, tapping SPECIAL on the title
    // screen would both cycle the difficulty AND kick off the match.
    if (event.target && event.target.closest && event.target.closest('#touchui, #rotate')) return;
    presses |= PRESS_CONFIRM;
    onPointer(event);
  }

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('pointermove', onPointer);
  target.addEventListener('pointerdown', onPointerDown);

  // Touch controls (the #touchui elements in index.html, visible only on touch devices):
  // a left-thumb stick for steering and PASS / SHOOT / SPRINT buttons. They feed the same
  // read() state as the keyboard, so the world never knows which device is playing.
  const touch = { x: 0, y: 0, sprint: false, shoot: false, pass: false, rush: false };
  const doc = target.document;
  if (doc) {
    const stick = doc.getElementById('stick');
    const knob = doc.getElementById('stick-knob');
    if (stick && knob) {
      let stickId = null;
      const setStick = (event) => {
        const rect = stick.getBoundingClientRect();
        let dx = event.clientX - (rect.left + rect.width / 2);
        let dy = event.clientY - (rect.top + rect.height / 2);
        const len = Math.hypot(dx, dy);
        const max = rect.width / 2 - 8;
        if (len > max) {
          dx = (dx / len) * max;
          dy = (dy / len) * max;
        }
        touch.x = dx / max;
        touch.y = dy / max;
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      };
      stick.addEventListener('pointerdown', (event) => {
        stickId = event.pointerId;
        stick.setPointerCapture(stickId);
        setStick(event);
      });
      stick.addEventListener('pointermove', (event) => {
        if (event.pointerId === stickId) setStick(event);
      });
      const endStick = (event) => {
        if (event.pointerId !== stickId) return;
        stickId = null;
        touch.x = 0;
        touch.y = 0;
        knob.style.transform = 'translate(-50%, -50%)';
      };
      stick.addEventListener('pointerup', endStick);
      stick.addEventListener('pointercancel', endStick);
    }
    const bindButton = (id, on, off) => {
      const el = doc.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        on();
      });
      el.addEventListener('pointerup', off);
      el.addEventListener('pointerleave', off);
      el.addEventListener('pointercancel', off);
    };
    bindButton('btn-pass', () => { presses |= PRESS_PASS; touch.pass = true; }, () => { touch.pass = false; });
    bindButton('btn-special', () => { presses |= PRESS_SPECIAL; presses |= PRESS_CONFIRM; }, () => {});
    bindButton('btn-shoot', () => { touch.shoot = true; presses |= PRESS_CONFIRM; }, () => { touch.shoot = false; });
    bindButton('btn-sprint', () => { touch.sprint = true; }, () => { touch.sprint = false; });
    bindButton('btn-switch', () => { presses |= PRESS_SWITCH; }, () => {});
    bindButton('btn-pause', () => { presses |= PRESS_PAUSE; }, () => {});
    bindButton('btn-lob', () => { presses |= PRESS_LOB; }, () => {});
    bindButton('btn-rush', () => { touch.rush = true; }, () => { touch.rush = false; });
  }

  return {
    read() {
      let x = 0;
      let y = 0;
      if (held.has('ArrowLeft') || held.has('KeyA')) x -= 1;
      if (held.has('ArrowRight') || held.has('KeyD')) x += 1;
      if (held.has('ArrowUp') || held.has('KeyW')) y -= 1;
      if (held.has('ArrowDown') || held.has('KeyS')) y += 1;
      if (Math.hypot(touch.x, touch.y) > 0.18) {
        x = touch.x;
        y = touch.y;
      }
      const length = Math.hypot(x, y) || 1;
      const mag = Math.min(1, length);
      return {
        x: (x / length) * mag,
        y: (y / length) * mag,
        sprint: held.has('ShiftLeft') || held.has('ShiftRight') || touch.sprint,
        shootHeld: shootHeld || touch.shoot,
        passHeld: held.has('KeyX') || held.has('KeyJ') || touch.pass,
        keeperRush: held.has('KeyR') || touch.rush,
      };
    },
    takePresses() {
      const taken = presses;
      presses = 0;
      return taken;
    },
    pointer() {
      return pointer;
    },
    dispose() {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('pointermove', onPointer);
      target.removeEventListener('pointerdown', onPointerDown);
    },
  };
}
