// The screenshot scenes behind ?shot=day|dusk|night|dawn|title. Each one plays the
// real rules forward from a fresh world, steered by a simple autopilot (gather the
// resource the player is shortest on, build a fire before dusk, stay in the light
// at night and fight wolves when healthy), so the frame is what a real game looks
// like and the same seed always gives the same frame.
import { FIELD, RECIPES, STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const TARGETS = {
  day: { day: 1, time: 50 },
  dusk: { day: 1, time: 72 },
  night: { day: 1, time: 88 },
  dawn: { day: 1, time: 111 },
};

/** What a comfortable stock looks like; the autopilot gathers the shortest one. */
const NEED = { wood: 6, stone: 4, berry: 4, fiber: 5, shroom: 2 };
const KINDMAP = { wood: 'tree', stone: 'rock', berry: 'bush', fiber: 'fiber', shroom: 'shroom' };

function afford(state, recipe) {
  const inv = state.player.inv;
  for (const k of Object.keys(recipe.cost)) if ((inv[k] ?? 0) < recipe.cost[k]) return false;
  return true;
}

function inPond(x, y, pad) {
  const nx = (x - 1075) / (135 + pad);
  const ny = (y - 600) / (58 + pad);
  return nx * nx + ny * ny < 1;
}

function nearestDrop(state, range) {
  const p = state.player;
  let best = null;
  let bestD = range;
  for (const d of state.drops) {
    const dist = Math.hypot(d.x - p.x, d.y - p.y);
    if (dist < bestD) {
      bestD = dist;
      best = d;
    }
  }
  return best;
}

function moveToward(input, p, tx, ty) {
  // Route around the pond instead of walking into it.
  const mx = (p.x + tx) / 2;
  const my = (p.y + ty) / 2;
  if (inPond(mx, my, 10) && !inPond(p.x, p.y, 0)) {
    tx = 1075;
    ty = 470;
  }
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 8) return;
  input.mx = dx / d;
  input.my = dy / d;
}

/** Did the pending craft land? Used to stop retrying a craft that cannot land. */
function craftLanded(pending, state) {
  if (!pending) return true;
  const p = state.player;
  if (pending.id === '1') return state.structures.some((s) => s.kind === 'fire');
  if (pending.id === '4') return state.structures.some((s) => s.kind === 'shelter');
  if (pending.id === '2') return p.torch;
  if (pending.id === '3') return p.axe;
  if (pending.id === '5') return p.inv.meal > pending.meal;
  if (pending.id === '6') return p.inv.roast > pending.roast;
  return true;
}

/** One autopilot decision per step: returns the input the world consumes. */
function autopilot(state, world, ctx) {
  const p = state.player;
  const input = {
    mx: 0, my: 0, sprint: false, gather: false, attack: false,
    craft: null, eat: null, mouseX: 0, mouseY: 0, clicked: false, clickX: 0, clickY: 0,
  };
  ctx.steps += 1;
  if (state.over) return input;

  // A craft issued last step that did not land is cooled down for 5 seconds.
  if (ctx.pending) {
    if (craftLanded(ctx.pending, state)) ctx.pending = null;
    else {
      ctx.cool[ctx.pending.id] = ctx.steps + 300;
      ctx.pending = null;
    }
  }

  // Eat when hungry.
  if (p.hunger < 35 && p.inv.meal > 0) input.eat = 'x';
  else if (p.hunger < 30 && p.inv.roast > 0) input.eat = 'x';
  else if (p.hunger < 25 && p.inv.berry > 0) input.eat = 'q';

  const fire = state.structures.find((s) => s.kind === 'fire');
  const shelter = state.structures.find((s) => s.kind === 'shelter');
  const byId = (id) => RECIPES.find((r) => r.id === id);

  // Craft in priority order: axe, fire, shelter, torch, meal.
  let wantCraft = null;
  if (!p.axe && afford(state, byId('axe')) && !ctx.cool['3']) wantCraft = '3';
  else if (!fire && afford(state, byId('fire')) && !ctx.cool['1']) wantCraft = '1';
  else if (fire && !shelter && afford(state, byId('shelter')) && !ctx.cool['4']) wantCraft = '4';
  else if (state.phase === 'dusk' && !p.torch && afford(state, byId('torch')) && !ctx.cool['2']) wantCraft = '2';
  else if (fire && p.inv.berry >= 2 && p.inv.meat >= 1 && world.nearFire(p.x, p.y, 150) && !ctx.cool['5']) wantCraft = '5';
  for (const k of Object.keys(ctx.cool)) if (ctx.cool[k] <= ctx.steps) delete ctx.cool[k];
  if (wantCraft) {
    // Build at the campsite clearing so the fire is central in the frame; a
    // shelter goes beside the fire instead of on top of it.
    let tx = FIELD.width / 2;
    let ty = 430;
    if (wantCraft === '4' && fire) {
      tx = Math.min(fire.x + 130, FIELD.width - 60);
      ty = fire.y;
    }
    const dc = Math.hypot(p.x - tx, p.y - ty);
    if ((wantCraft === '1' || wantCraft === '4') && dc > 70) {
      moveToward(input, p, tx, ty);
      return input;
    }
    input.craft = wantCraft;
    ctx.pending = { id: wantCraft, meal: p.inv.meal, roast: p.inv.roast };
    return input;
  }

  // Night: wolves. Healthy -> hunt the nearest; hurt -> hide by the fire.
  if (state.phase === 'night' && state.wolves.length > 0) {
    let wolf = null;
    let wd = Infinity;
    for (const w of state.wolves) {
      const d = Math.hypot(w.x - p.x, w.y - p.y);
      if (d < wd) {
        wd = d;
        wolf = w;
      }
    }
    if (wolf) {
      // Hunt the first wolf for meat, then hold by the fire: the wolves circle
      // the light instead of being wiped out, so the night stays threatening.
      if (p.hp > 70 && wd < 200 && state.stats.killed < 1) {
        if (wd < 62) {
          input.attack = true;
          input.faceX = wolf.x;
          input.faceY = wolf.y;
        } else {
          moveToward(input, p, wolf.x, wolf.y);
          input.faceX = wolf.x;
          input.faceY = wolf.y;
        }
        return input;
      }
      // Defensive: fetch a nearby meat drop first, else hold by the fire.
      const drop = nearestDrop(state, 260);
      if (drop && p.hp > 60) {
        moveToward(input, p, drop.x, drop.y);
        return input;
      }
      if (fire) {
        const df = Math.hypot(p.x - fire.x, p.y - fire.y);
        if (df > 70) {
          moveToward(input, p, fire.x, fire.y);
          return input;
        }
        // Stand by the fire, facing the nearest wolf.
        input.faceX = wolf.x;
        input.faceY = wolf.y;
        if (wd < 62) input.attack = true;
        return input;
      }
    }
  }

  // Fetch a dropped item (meat from a wolf) before gathering more.
  const drop = nearestDrop(state, 320);
  if (drop) {
    moveToward(input, p, drop.x, drop.y);
    return input;
  }

  // Day: gather whichever stock is shortest against its need, nearest node first.
  let target = null;
  let bestRatio = Infinity;
  for (const item of Object.keys(NEED)) {
    const node = world.nearestOfKind(KINDMAP[item], p.x, p.y);
    if (!node) continue;
    const ratio = (p.inv[item] ?? 0) / NEED[item];
    if (ratio < bestRatio) {
      bestRatio = ratio;
      target = node;
    }
  }
  if (target) {
    const d = Math.hypot(target.x - p.x, target.y - p.y);
    if (d < 46) {
      input.gather = true;
      input.faceX = target.x;
      input.faceY = target.y;
      return input;
    }
    moveToward(input, p, target.x, target.y);
    return input;
  }
  // Nothing left to gather: idle at the campsite.
  moveToward(input, p, FIELD.width / 2, 430);
  return input;
}

/**
 * Set `world` to the named scene and return the screen to draw over it and the
 * best score to show. Unknown names stage the title scene.
 */
export function stageShot(name, world) {
  world.reset();
  const ctx = { steps: 0, cool: {}, pending: null };
  if (!TARGETS[name]) {
    for (let i = 0; i < 3 / STEP; i += 1) {
      world.step(STEP, autopilot(world.state, world, ctx));
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const target = TARGETS[name];
  const maxSteps = Math.ceil(300 / STEP);
  for (let i = 0; i < maxSteps; i += 1) {
    if (world.state.over) break;
    if (world.state.day > target.day) break;
    if (world.state.day === target.day && world.state.time >= target.time) break;
    world.step(STEP, autopilot(world.state, world, ctx));
  }
  const over = world.state.over;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
