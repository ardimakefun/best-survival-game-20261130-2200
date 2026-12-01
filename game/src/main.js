// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the world layout. ?shot=day|dusk|night|dawn|title (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady for a
// screenshot, plus window.__shotState with the staged numbers for verification.
import { BEST_DAYS_KEY, BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_CRAFT, EVENT_EAT, EVENT_HURT, EVENT_KILL, EVENT_OVER, EVENT_PICKUP } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, HUD, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';
import { createAudio } from './audio.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

const INV_KEYS = ['wood', 'stone', 'berry', 'fiber', 'meat', 'shroom', 'meal', 'roast'];

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}
function readBestDays() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_DAYS_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}
function saveBest(value, days) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
    window.localStorage.setItem(BEST_DAYS_KEY, String(days));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, readBestDays());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else {
      const s = world.state;
      window.__shotState = {
        day: s.day, time: Math.round(s.time), phase: s.phase,
        hp: Math.round(s.player.hp), hunger: Math.round(s.player.hunger),
        inv: s.player.inv, axe: s.player.axe, torch: s.player.torch,
        wolves: s.wolves.length, kills: s.stats.killed,
        structures: s.structures.map((x) => x.kind), score: s.score, over: s.over,
      };
      window.__shotReady = true;
    }
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let bestDays = readBestDays();
  let accumulator = 0;
  let last = performance.now();
  let prevSpace = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce('Playing. Gather by day, survive the night.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      bestDays = Math.max(bestDays, world.state.day);
      saveBest(best, bestDays);
    }
    announce(`The night took you. You survived ${world.state.day} days. Score ${world.state.score}. Best ${best}.`);
  }

  function handleEvents(events) {
    if (events & EVENT_HURT) audio.hurt();
    if (events & EVENT_PICKUP) audio.pickup();
    if (events & EVENT_CRAFT) audio.craft();
    if (events & EVENT_KILL) audio.kill();
    if (events & EVENT_EAT) audio.eat();
    if (events & EVENT_OVER) endGame();
  }

  /** Route one frame's raw input: HUD clicks become craft/eat, field clicks attack. */
  function routeInput(raw) {
    const routed = { ...raw, attack: false, faceX: undefined, faceY: undefined };
    // Space (edge) attacks during play.
    if (raw.space && !prevSpace && screen === SCREEN_PLAY) routed.attack = true;
    prevSpace = raw.space;
    if (!raw.clicked) return routed;
    // Craft buttons.
    for (const b of HUD.craftButtons) {
      if (raw.clickX >= b.x && raw.clickX <= b.x + b.w && raw.clickY >= b.y && raw.clickY <= b.y + b.h) {
        const recipeIndex = HUD.craftButtons.indexOf(b);
        routed.craft = String(recipeIndex + 1);
        routed.gather = false;
        return routed;
      }
    }
    // Inventory slots: click berries to eat one, a meal to eat it.
    const inv = HUD.invBar;
    if (raw.clickX >= inv.x && raw.clickX <= inv.x + inv.w && raw.clickY >= inv.y && raw.clickY <= inv.y + inv.h) {
      const slotW = 46;
      const gap = 8;
      const startX = (1280 - (INV_KEYS.length * slotW + (INV_KEYS.length - 1) * gap)) / 2;
      const idx = Math.floor((raw.clickX - startX) / (slotW + gap));
      if (idx >= 0 && idx < INV_KEYS.length) {
        const key = INV_KEYS[idx];
        if (key === 'berry') routed.eat = 'q';
        else if (key === 'meal' || key === 'roast') routed.eat = 'x';
      }
      routed.gather = false;
      return routed;
    }
    // Field click: aim + swing, unless it lands on a nearby resource (then gather).
    if (screen === SCREEN_PLAY) {
      const p = world.state.player;
      const target = world.nearestResource(raw.clickX, raw.clickY, 70);
      if (target && Math.hypot(target.x - p.x, target.y - p.y) < 56) {
        routed.gather = true;
      } else {
        routed.attack = true;
        routed.faceX = raw.clickX;
        routed.faceY = raw.clickY;
      }
    }
    return routed;
  }

  function handleActions(raw) {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (raw.clicked && screen === SCREEN_TITLE) startGame();
    else if (raw.clicked && screen === SCREEN_OVER) startGame();
    else if (raw.clicked && screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
  }

  function step(raw) {
    if (screen === SCREEN_TITLE) {
      // A quiet day scene behind the title; restart it if the demo ever drifts
      // into night or the idle player gets hurt, so the title stays inviting.
      if (world.state.over || world.state.time > 55) world.reset();
      world.step(STEP, {
        mx: 0, my: 0, sprint: false, gather: false, attack: false,
        craft: null, eat: null, mouseX: 0, mouseY: 0, clicked: false, clickX: 0, clickY: 0,
      });
      return;
    }
    const events = world.step(STEP, raw);
    handleEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const raw0 = routeInput(input.read());
    handleActions(raw0);
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      let raw = raw0;
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(raw);
        accumulator -= STEP;
        // One-shot inputs (craft, eat, attack, click) fire on the first sub-step
        // only; held inputs (move, sprint, gather) stay live for catch-up steps.
        raw = { ...raw, craft: null, eat: null, attack: false, clicked: false, faceX: undefined, faceY: undefined };
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, bestDays);
  }

  // Leaving the tab pauses a running game rather than letting wolves hunt unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  window.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() === 'm') audio.toggleMute();
  });

  announce('Emberfall. Press Space or click to start.');
  // Debug/verification handle: lets a test drive the live world (move, gather,
  // craft, force night) without changing the game. Read-only for players.
  window.__emberfall = world;
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
