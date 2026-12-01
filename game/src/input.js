// Keyboard + mouse, reduced to one small input object per frame. The world never
// sees keys or pixels, only this: a move direction, sprint, gather-hold, attack,
// a craft key, eat keys, and the mouse position in logical field coordinates.
// Mouse clicks on the HUD (inventory/craft bar) are reported as clicks so main.js
// can route them; clicks on the field become a gather/attack target.
import { FIELD } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

export function createInput(canvas) {
  const keys = new Set();
  const mouse = { x: FIELD.width / 2, y: FIELD.height / 2, down: false, clicked: false, clickX: 0, clickY: 0 };
  let actions = 0;
  let craftKey = null;
  let eatKey = null;

  function toLogical(event) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
    const ox = (rect.width - FIELD.width * scale) / 2;
    const oy = (rect.height - FIELD.height * scale) / 2;
    return {
      x: (event.clientX - rect.left - ox) / scale,
      y: (event.clientY - rect.top - oy) / scale,
    };
  }

  function onKeyDown(event) {
    if (event.repeat) return;
    const k = event.key.toLowerCase();
    keys.add(k);
    if (k === ' ' || k === 'enter') {
      actions |= ACTION_CONFIRM;
      event.preventDefault();
    }
    if (k === 'p' || k === 'escape') actions |= ACTION_PAUSE;
    if (k >= '1' && k <= '6') craftKey = k;
    if (k === 'q' || k === 'x') eatKey = k;
  }
  function onKeyUp(event) {
    keys.delete(event.key.toLowerCase());
  }
  function onMouseMove(event) {
    const p = toLogical(event);
    mouse.x = p.x;
    mouse.y = p.y;
  }
  function onMouseDown(event) {
    const p = toLogical(event);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.down = true;
    mouse.clicked = true;
    mouse.clickX = p.x;
    mouse.clickY = p.y;
  }
  function onMouseUp() {
    mouse.down = false;
  }
  function onBlur() {
    keys.clear();
    mouse.down = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('blur', onBlur);

  return {
    /** The move + action input for this frame; call once per frame. */
    read() {
      let mx = 0;
      let my = 0;
      if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
      if (keys.has('d') || keys.has('arrowright')) mx += 1;
      if (keys.has('w') || keys.has('arrowup')) my -= 1;
      if (keys.has('s') || keys.has('arrowdown')) my += 1;
      const len = Math.hypot(mx, my);
      if (len > 0) {
        mx /= len;
        my /= len;
      }
      const out = {
        mx,
        my,
        sprint: keys.has('shift'),
        gather: keys.has('e') || mouse.down,
        attack: false,
        space: keys.has(' '),
        craft: craftKey,
        eat: eatKey,
        mouseX: mouse.x,
        mouseY: mouse.y,
        clicked: mouse.clicked,
        clickX: mouse.clickX,
        clickY: mouse.clickY,
      };
      craftKey = null;
      eatKey = null;
      mouse.clicked = false;
      return out;
    },
    /** One-shot actions (confirm / pause), consumed on read. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
