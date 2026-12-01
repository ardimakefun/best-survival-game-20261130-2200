// Emberfall's simulation: one fixed-step world. Day/night, hunger and health,
// gathering, crafting, building, and wolves that hunt at night. Nothing here
// touches the DOM or Math.random; every random choice comes from the seeded rng,
// so a ?seed=N world plays the same way every time.
import {
  DAY_LENGTH, FIELD, GATHER, ITEMS, PHASES, PLAYER, RECIPES, VITALS, WOLF, WORLD_GEN,
} from './config.js';

export const EVENT_HURT = 1;
export const EVENT_OVER = 2;
export const EVENT_CRAFT = 4;
export const EVENT_PICKUP = 8;
export const EVENT_KILL = 16;
export const EVENT_NIGHT = 32;
export const EVENT_DAWN = 64;
export const EVENT_EAT = 128;

const KIND_TREE = 'tree';
const KIND_ROCK = 'rock';
const KIND_BUSH = 'bush';
const KIND_FIBER = 'fiber';
const KIND_SHROOM = 'shroom';

export function phaseAt(time) {
  for (const p of PHASES) if (time >= p.from && time < p.to) return p.name;
  return 'day';
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function inPond(x, y, pad) {
  const p = WORLD_GEN.pond;
  const nx = (x - p.x) / (p.rx + pad);
  const ny = (y - p.y) / (p.ry + pad);
  return nx * nx + ny * ny < 1;
}

function pushOutOfPond(state) {
  const p = WORLD_GEN.pond;
  const pl = state.player;
  const nx = (pl.x - p.x) / (p.rx + PLAYER.radius);
  const ny = (pl.y - p.y) / (p.ry + PLAYER.radius);
  const d2 = nx * nx + ny * ny;
  if (d2 < 1 && d2 > 0.0001) {
    const s = 1 / Math.sqrt(d2);
    pl.x = p.x + nx * s * (p.rx + PLAYER.radius);
    pl.y = p.y + ny * s * (p.ry + PLAYER.radius);
  }
}

export function createWorld(rng) {
  const state = {
    day: 1,
    time: 8, // start mid-morning so the first day is for gathering
    phase: 'day',
    player: null,
    resources: [],
    structures: [],
    wolves: [],
    drops: [],
    particles: [],
    floats: [],
    decor: [],
    stars: [],
    clouds: [],
    stats: { gathered: 0, killed: 0, crafted: 0, eaten: 0 },
    score: 0,
    over: false,
    message: '',
    messageT: 0,
    spawnT: 0,
    fireFxT: 0,
    gatherTarget: null,
    gatherProgress: 0,
  };

  function setMessage(text) {
    state.message = text;
    state.messageT = 4;
  }

  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i += 1) {
      const a = rng.range(0, Math.PI * 2);
      const v = rng.range(speed * 0.4, speed);
      state.particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30,
        life: rng.range(0.35, 0.7), maxLife: 0.7, size: rng.range(2, 4.5), color, gravity: 260,
      });
    }
  }

  function floatText(x, y, text, color) {
    state.floats.push({ x, y, text, life: 1.3, maxLife: 1.3, color });
  }

  function scatter(count, minDist, avoidCenter, avoidPond) {
    const pts = [];
    let guard = 0;
    while (pts.length < count && guard < 4000) {
      guard += 1;
      const x = rng.range(FIELD.groundLeft + 40, FIELD.groundRight - 40);
      const y = rng.range(FIELD.groundTop + 50, FIELD.groundBottom - 30);
      if (avoidCenter && dist(x, y, FIELD.width / 2, 430) < 110) continue;
      if (avoidPond && inPond(x, y, 30)) continue;
      let ok = true;
      for (const p of pts) if (dist(x, y, p.x, p.y) < minDist) { ok = false; break; }
      if (ok) pts.push({ x, y });
    }
    return pts;
  }

  function reset() {
    state.day = 1;
    state.time = 8;
    state.phase = 'day';
    state.structures = [];
    state.wolves = [];
    state.drops = [];
    state.particles = [];
    state.floats = [];
    state.stats = { gathered: 0, killed: 0, crafted: 0, eaten: 0 };
    state.score = 0;
    state.over = false;
    state.message = '';
    state.messageT = 0;
    state.spawnT = 0;
    state.gatherTarget = null;
    state.gatherProgress = 0;
    state.player = {
      x: FIELD.width / 2, y: 430, face: -Math.PI / 2,
      hp: VITALS.maxHealth, hunger: VITALS.maxHunger,
      swingT: 0, swingCd: 0, hurtT: 0, moving: false, sprinting: false,
      axe: false, torch: false,
      inv: { wood: 0, stone: 0, berry: 0, fiber: 0, meat: 0, shroom: 0, meal: 0, roast: 0 },
    };
    state.resources = [];
    for (const p of scatter(WORLD_GEN.trees, 74, true, true)) {
      state.resources.push({ kind: KIND_TREE, x: p.x, y: p.y, left: GATHER.tree.hits, max: GATHER.tree.hits, regrow: 0, seed: rng.next() });
    }
    for (const p of scatter(WORLD_GEN.rocks, 80, true, true)) {
      state.resources.push({ kind: KIND_ROCK, x: p.x, y: p.y, left: GATHER.rock.hits, max: GATHER.rock.hits, regrow: 0, seed: rng.next() });
    }
    for (const p of scatter(WORLD_GEN.bushes, 80, true, true)) {
      state.resources.push({ kind: KIND_BUSH, x: p.x, y: p.y, left: GATHER.bush.hits, max: GATHER.bush.hits, regrow: 0, seed: rng.next() });
    }
    for (const p of scatter(WORLD_GEN.fiber, 70, true, true)) {
      state.resources.push({ kind: KIND_FIBER, x: p.x, y: p.y, left: GATHER.fiber.hits, max: GATHER.fiber.hits, regrow: 0, seed: rng.next() });
    }
    for (const p of scatter(WORLD_GEN.shrooms, 80, true, true)) {
      state.resources.push({ kind: KIND_SHROOM, x: p.x, y: p.y, left: GATHER.shroom.hits, max: GATHER.shroom.hits, regrow: 0, seed: rng.next() });
    }
    state.decor = [];
    for (const p of scatter(46, 26, false, true)) {
      state.decor.push({ kind: rng.pick(['tuft', 'flower', 'pebble', 'tuft', 'flower']), x: p.x, y: p.y, seed: rng.next() });
    }
    state.stars = [];
    for (let i = 0; i < 70; i += 1) {
      state.stars.push({ x: rng.range(0, FIELD.width), y: rng.range(2, FIELD.skyH - 8), r: rng.range(0.6, 1.8), tw: rng.range(0, Math.PI * 2) });
    }
    state.clouds = [];
    for (let i = 0; i < 5; i += 1) {
      state.clouds.push({ x: rng.range(0, FIELD.width), y: rng.range(14, 72), s: rng.range(0.7, 1.5), speed: rng.range(4, 10) });
    }
    setMessage('Day 1 — gather wood, stone and berries before dark.');
  }

  function nearestResource(x, y, range) {
    let best = null;
    let bestD = range;
    for (const r of state.resources) {
      if (r.left <= 0) continue;
      const d = dist(x, y, r.x, r.y);
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    }
    return best;
  }

  function nearestOfKind(kind, x, y) {
    let best = null;
    let bestD = Infinity;
    for (const r of state.resources) {
      if (r.kind !== kind || r.left <= 0) continue;
      const d = dist(x, y, r.x, r.y);
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    }
    return best;
  }

  function nearFire(x, y, range) {
    for (const s of state.structures) {
      if (s.kind === 'fire' && dist(x, y, s.x, s.y) <= range) return true;
    }
    return false;
  }

  function nearShelter(x, y, range) {
    for (const s of state.structures) {
      if (s.kind === 'shelter' && dist(x, y, s.x, s.y) <= range) return true;
    }
    return false;
  }

  function canAfford(cost) {
    const inv = state.player.inv;
    for (const k of Object.keys(cost)) if ((inv[k] ?? 0) < cost[k]) return false;
    return true;
  }

  function pay(cost) {
    const inv = state.player.inv;
    for (const k of Object.keys(cost)) inv[k] -= cost[k];
  }

  function tryCraft(id) {
    const recipe = RECIPES.find((r) => r.id === id);
    if (!recipe) return 0;
    const p = state.player;
    if (!canAfford(recipe.cost)) {
      setMessage(`Need ${Object.entries(recipe.cost).map(([k, v]) => `${v} ${ITEMS[k].name}`).join(' + ')} for ${recipe.name}.`);
      return 0;
    }
    if (recipe.needsFire && !nearFire(p.x, p.y, 150)) {
      setMessage(`${recipe.name} needs a campfire nearby.`);
      return 0;
    }
    if (recipe.id === 'torch' && p.torch) {
      setMessage('Already carrying a torch.');
      return 0;
    }
    if (recipe.id === 'axe' && p.axe) {
      setMessage('Already have a stone axe.');
      return 0;
    }
    if (recipe.place) {
      // Try the facing spot first, then wider and turned spots, so a fire never
      // blocks a shelter (or the reverse) just because the first spot is taken.
      const spots = [];
      for (const r of [52, 110]) {
        for (const da of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
          spots.push({
            x: p.x + Math.cos(p.face + da) * r,
            y: Math.min(Math.max(p.y + Math.sin(p.face + da) * r, FIELD.groundTop + 40), FIELD.groundBottom - 20),
          });
        }
      }
      const clear = (px, py) => {
        if (px < FIELD.groundLeft + 20 || px > FIELD.groundRight - 20) return false;
        if (inPond(px, py, 20)) return false;
        for (const r of state.resources) {
          if (r.left > 0 && dist(px, py, r.x, r.y) < 58) return false;
        }
        for (const s of state.structures) {
          if (dist(px, py, s.x, s.y) < 85) return false;
        }
        return true;
      };
      const spot = spots.find((s) => clear(s.x, s.y));
      if (!spot) {
        setMessage('No room here — move to open ground and try again.');
        return 0;
      }
      const px = spot.x;
      const py = spot.y;
      pay(recipe.cost);
      state.structures.push({ kind: recipe.id, x: px, y: py });
      burst(px, py, '#f2c94c', 12, 90);
      floatText(px, py - 24, `${recipe.name} built!`, '#ffe9a8');
      setMessage(recipe.id === 'fire' ? 'Campfire lit — its light keeps wolves back.' : 'Shelter raised — rest inside to heal.');
      state.stats.crafted += 1;
      return EVENT_CRAFT;
    }
    pay(recipe.cost);
    if (recipe.id === 'torch') p.torch = true;
    else if (recipe.id === 'axe') p.axe = true;
    else if (recipe.id === 'meal') p.inv.meal += 1;
    else if (recipe.id === 'roast') p.inv.roast += 1;
    burst(p.x, p.y - 10, '#f2c94c', 10, 70);
    floatText(p.x, p.y - 30, recipe.name, '#ffe9a8');
    setMessage(recipe.id === 'meal' || recipe.id === 'roast' ? `${recipe.name} ready — press X to eat.` : `${recipe.name} ready.`);
    state.stats.crafted += 1;
    return EVENT_CRAFT;
  }

  function tryEat(kind) {
    const p = state.player;
    if (kind === 'q') {
      if (p.inv.berry <= 0) {
        setMessage('No berries — pick some from a bush.');
        return 0;
      }
      p.inv.berry -= 1;
      p.hunger = Math.min(VITALS.maxHunger, p.hunger + VITALS.berryHunger);
      p.statsEaten = (p.statsEaten ?? 0) + 1;
      state.stats.eaten += 1;
      floatText(p.x, p.y - 30, `+${VITALS.berryHunger} food`, '#ffb37a');
      return EVENT_EAT;
    }
    if (kind === 'x') {
      if (p.inv.meal > 0) {
        p.inv.meal -= 1;
        p.hunger = Math.min(VITALS.maxHunger, p.hunger + VITALS.mealHunger);
        p.hp = Math.min(VITALS.maxHealth, p.hp + VITALS.mealHeal);
        state.stats.eaten += 1;
        floatText(p.x, p.y - 30, `+${VITALS.mealHunger} food  +${VITALS.mealHeal} health`, '#ffe9a8');
        return EVENT_EAT;
      }
      if (p.inv.roast > 0) {
        p.inv.roast -= 1;
        p.hunger = Math.min(VITALS.maxHunger, p.hunger + VITALS.roastHunger);
        state.stats.eaten += 1;
        floatText(p.x, p.y - 30, `+${VITALS.roastHunger} food`, '#ffb37a');
        return EVENT_EAT;
      }
      setMessage('Nothing cooked to eat — craft a meal at a campfire.');
      return 0;
    }
    return 0;
  }

  function spawnWolf(edge) {
    const margin = 30;
    let x;
    let y;
    if (edge === 0) { x = rng.range(60, FIELD.width - 60); y = FIELD.groundTop + margin; }
    else if (edge === 1) { x = rng.range(60, FIELD.width - 60); y = FIELD.groundBottom - margin; }
    else if (edge === 2) { x = FIELD.groundLeft + margin; y = rng.range(FIELD.groundTop + 40, FIELD.groundBottom - 40); }
    else { x = FIELD.groundRight - margin; y = rng.range(FIELD.groundTop + 40, FIELD.groundBottom - 40); }
    // Never spawn on top of the player.
    if (dist(x, y, state.player.x, state.player.y) < 320) {
      x = FIELD.width - x;
      y = FIELD.groundBottom - (y - FIELD.groundTop);
    }
    state.wolves.push({
      x, y, hp: WOLF.hp, cd: 0, face: 0, state: 'hunt', runT: rng.range(0, 0.4), stepT: rng.next() * 0.3,
    });
    burst(x, y, '#8b93a3', 6, 50);
  }

  function damagePlayer(amount, fromX, fromY) {
    const p = state.player;
    if (p.hurtT > 0 || state.over) return 0;
    p.hp -= amount;
    p.hurtT = VITALS.maxHealth > 0 ? PLAYER.hurtInvulnerable : 0;
    const a = Math.atan2(p.y - fromY, p.x - fromX);
    p.x = Math.min(Math.max(p.x + Math.cos(a) * 26, FIELD.groundLeft + PLAYER.radius), FIELD.groundRight - PLAYER.radius);
    p.y = Math.min(Math.max(p.y + Math.sin(a) * 26, FIELD.groundTop + PLAYER.radius), FIELD.groundBottom - PLAYER.radius);
    burst(p.x, p.y, '#e5484d', 10, 110);
    floatText(p.x, p.y - 30, `-${amount}`, '#ff6b6b');
    if (p.hp <= 0) {
      p.hp = 0;
      state.over = true;
      return EVENT_HURT | EVENT_OVER;
    }
    return EVENT_HURT;
  }

  function swingAttack() {
    const p = state.player;
    let events = 0;
    const dmg = p.axe ? 2 : 1;
    for (const w of state.wolves) {
      const d = dist(p.x, p.y, w.x, w.y);
      if (d > PLAYER.attackRange + WOLF.radius) continue;
      const ang = Math.atan2(w.y - p.y, w.x - p.x);
      let diff = Math.abs(ang - p.face);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (diff > PLAYER.attackArc) continue;
      w.hp -= dmg;
      burst(w.x, w.y, '#f2c94c', 8, 90);
      floatText(w.x, w.y - 24, `-${dmg}`, '#ffe9a8');
      if (w.hp <= 0) {
        w.dead = true;
        state.drops.push({ kind: 'meat', x: w.x, y: w.y, t: 0 });
        burst(w.x, w.y, '#9aa3ad', 16, 130);
        floatText(w.x, w.y - 34, 'Wolf down! +2 meat', '#ffe9a8');
        state.stats.killed += 1;
        events |= EVENT_KILL;
      }
    }
    state.wolves = state.wolves.filter((w) => !w.dead);
    return events;
  }

  function step(dt, input) {
    if (state.over) return 0;
    let events = 0;
    const p = state.player;
    const prevPhase = state.phase;

    // --- clock ---
    state.time += dt;
    if (state.time >= DAY_LENGTH) {
      state.time -= DAY_LENGTH;
      state.day += 1;
      setMessage(`Day ${state.day} — the forest is yours again. Gather, build, survive.`);
    }
    state.phase = phaseAt(state.time);
    if (prevPhase !== state.phase) {
      if (state.phase === 'night') {
        setMessage('Night falls — wolves are coming. Stay near the fire!');
        spawnWolf(rng.int(0, 3));
        spawnWolf(rng.int(0, 3));
        state.spawnT = WOLF.spawnInterval;
        events |= EVENT_NIGHT;
      } else if (state.phase === 'dawn') {
        for (const w of state.wolves) w.state = 'flee';
        setMessage('Dawn breaks — you survived the night.');
        events |= EVENT_DAWN;
      } else if (state.phase === 'dusk') {
        setMessage('Dusk — finish gathering, light a fire soon.');
      }
    }

    // --- movement ---
    const speed = input.sprint && p.hunger > 5 ? PLAYER.sprint : PLAYER.speed;
    p.sprinting = input.sprint && (input.mx !== 0 || input.my !== 0) && p.hunger > 5;
    p.moving = input.mx !== 0 || input.my !== 0;
    if (p.moving) {
      p.x += input.mx * speed * dt;
      p.y += input.my * speed * dt;
      p.face = Math.atan2(input.my, input.mx);
    }
    p.x = Math.min(Math.max(p.x, FIELD.groundLeft + PLAYER.radius), FIELD.groundRight - PLAYER.radius);
    p.y = Math.min(Math.max(p.y, FIELD.groundTop + PLAYER.radius), FIELD.groundBottom - PLAYER.radius);
    // A click aims the player (attack direction) without moving them.
    if (input.faceX !== undefined && input.faceY !== undefined) {
      p.face = Math.atan2(input.faceY - p.y, input.faceX - p.x);
    }
    pushOutOfPond(state);
    for (const r of state.resources) {
      if (r.left <= 0 || (r.kind !== KIND_TREE && r.kind !== KIND_ROCK)) continue;
      const d = dist(p.x, p.y, r.x, r.y);
      const min = PLAYER.radius + 15;
      if (d < min && d > 0.001) {
        p.x = r.x + ((p.x - r.x) / d) * min;
        p.y = r.y + ((p.y - r.y) / d) * min;
      }
    }
    for (const s of state.structures) {
      const min = PLAYER.radius + (s.kind === 'fire' ? 24 : 30);
      const d = dist(p.x, p.y, s.x, s.y);
      if (d < min && d > 0.001) {
        p.x = s.x + ((p.x - s.x) / d) * min;
        p.y = s.y + ((p.y - s.y) / d) * min;
      }
    }

    // --- hunger / health ---
    const drain = (state.phase === 'night' ? VITALS.hungerDrainNight : VITALS.hungerDrainDay)
      + (p.sprinting ? VITALS.hungerDrainSprint : 0);
    p.hunger = Math.max(0, p.hunger - drain * dt);
    if (p.hunger <= 0) {
      p.hp -= VITALS.starveDps * dt;
      if (p.hp <= 0) {
        p.hp = 0;
        state.over = true;
        return events | EVENT_OVER;
      }
    } else if (p.hunger > 55 && p.hurtT <= 0) {
      const warm = nearFire(p.x, p.y, 150) || nearShelter(p.x, p.y, 85);
      p.hp = Math.min(VITALS.maxHealth, p.hp + (warm ? VITALS.regenNearFire : VITALS.regenFed) * dt);
    }
    if (p.hurtT > 0) p.hurtT -= dt;
    if (p.swingT > 0) p.swingT -= dt;
    if (p.swingCd > 0) p.swingCd -= dt;

    // --- gather ---
    const target = nearestResource(p.x, p.y, PLAYER.gatherRange);
    state.gatherTarget = target;
    if (input.gather && target && !p.moving) {
      const spec = GATHER[target.kind];
      const rate = p.axe ? 2 : 1;
      state.gatherProgress += (dt * rate) / (spec.hits * 0.55);
      if (state.gatherProgress >= 1) {
        state.gatherProgress = 0;
        target.left -= 1;
        p.inv[spec.item] = (p.inv[spec.item] ?? 0) + spec.yield;
        state.stats.gathered += 1;
        burst(target.x, target.y - 8, '#d8c08a', 8, 80);
        floatText(target.x, target.y - 30, `+${spec.yield} ${ITEMS[spec.item].name}`, '#ffe9a8');
        if (target.left <= 0) target.regrow = spec.regrow;
        events |= EVENT_PICKUP;
      }
    } else {
      state.gatherProgress = Math.max(0, state.gatherProgress - dt * 2);
    }
    for (const r of state.resources) {
      if (r.left <= 0 && r.regrow > 0) {
        r.regrow -= dt;
        if (r.regrow <= 0) {
          r.left = r.max;
          r.regrow = 0;
        }
      }
    }

    // --- attack ---
    if (input.attack && p.swingCd <= 0) {
      p.swingT = PLAYER.swingTime;
      p.swingCd = PLAYER.swingCooldown;
      events |= swingAttack();
    }

    // --- craft / eat ---
    if (input.craft) {
      const recipe = RECIPES[Number(input.craft) - 1];
      if (recipe) events |= tryCraft(recipe.id);
    }
    if (input.eat) events |= tryEat(input.eat);

    // --- drops ---
    for (const d of state.drops) {
      d.t += dt;
      if (dist(p.x, p.y, d.x, d.y) < PLAYER.pickupRange) {
        p.inv.meat = (p.inv.meat ?? 0) + 2;
        floatText(p.x, p.y - 30, '+2 Meat', '#ffe9a8');
        d.taken = true;
        events |= EVENT_PICKUP;
      }
    }
    state.drops = state.drops.filter((d) => !d.taken && d.t < 60);

    // --- wolves ---
    if (state.phase === 'night') {
      state.spawnT -= dt;
      const cap = Math.min(2 + (state.day - 1), 5);
      if (state.spawnT <= 0 && state.wolves.length < cap) {
        spawnWolf(rng.int(0, 3));
        state.spawnT = WOLF.spawnInterval;
      }
    }
    for (const w of state.wolves) {
      if (w.cd > 0) w.cd -= dt;
      w.runT += dt;
      w.stepT += dt;
      if (w.state === 'flee') {
        const ex = w.x < FIELD.width / 2 ? FIELD.groundLeft - 60 : FIELD.groundRight + 60;
        const ey = w.y < (FIELD.groundTop + FIELD.groundBottom) / 2 ? FIELD.groundTop - 40 : FIELD.groundBottom + 40;
        const a = Math.atan2(ey - w.y, ex - w.x);
        w.x += Math.cos(a) * WOLF.speed * 1.25 * dt;
        w.y += Math.sin(a) * WOLF.speed * 1.25 * dt;
        w.face = a;
        continue;
      }
      const d = dist(w.x, w.y, p.x, p.y);
      let ax = (p.x - w.x) / (d || 1);
      let ay = (p.y - w.y) / (d || 1);
      // Keep out of firelight and shelter: slide around the edge instead.
      for (const s of state.structures) {
        const keep = s.kind === 'fire' ? 165 : 95;
        const sd = dist(w.x, w.y, s.x, s.y);
        if (sd < keep) {
          const ox = (w.x - s.x) / (sd || 1);
          const oy = (w.y - s.y) / (sd || 1);
          const tx = -oy;
          const ty = ox;
          const toward = tx * ax + ty * ay;
          const sgn = toward >= 0 ? 1 : -1;
          ax = ax * 0.35 + (ox * 0.6 + tx * sgn * 0.7);
          ay = ay * 0.35 + (oy * 0.6 + ty * sgn * 0.7);
          const al = Math.hypot(ax, ay) || 1;
          ax /= al;
          ay /= al;
        }
      }
      const wspeed = Math.min(WOLF.speed + WOLF.speedPerDay * (state.day - 1), WOLF.maxSpeed);
      w.x += ax * wspeed * dt;
      w.y += ay * wspeed * dt;
      w.face = Math.atan2(ay, ax);
      w.x = Math.min(Math.max(w.x, FIELD.groundLeft - 20), FIELD.groundRight + 20);
      w.y = Math.min(Math.max(w.y, FIELD.groundTop - 20), FIELD.groundBottom + 20);
      if (d < WOLF.biteRange && w.cd <= 0) {
        w.cd = WOLF.biteCooldown;
        events |= damagePlayer(WOLF.bite, w.x, w.y);
        if (state.over) return events | EVENT_OVER;
      }
    }
    state.wolves = state.wolves.filter((w) => w.x > FIELD.groundLeft - 55 && w.x < FIELD.groundRight + 55 && w.y > FIELD.groundTop - 55 && w.y < FIELD.groundBottom + 55);

    // --- fire effects (visual only, driven by the clock) ---
    state.fireFxT += dt;
    if (state.fireFxT > 0.12) {
      state.fireFxT = 0;
      for (const s of state.structures) {
        if (s.kind !== 'fire') continue;
        state.particles.push({
          x: s.x + rng.range(-4, 4), y: s.y - 6, vx: rng.range(-6, 6), vy: rng.range(-46, -26),
          life: rng.range(0.4, 0.9), maxLife: 0.9, size: rng.range(1.5, 3), color: rng.pick(['#ff9a3c', '#ffc46b', '#ff6b35']), gravity: -30,
        });
        if (rng.next() < 0.5) {
          state.particles.push({
            x: s.x + rng.range(-3, 3), y: s.y - 14, vx: rng.range(-4, 4), vy: rng.range(-30, -18),
            life: rng.range(1.2, 2), maxLife: 2, size: rng.range(3, 6), color: 'rgba(200,200,200,0.35)', gravity: -12,
          });
        }
      }
    }

    // --- particles / floats / clouds ---
    for (const pt of state.particles) {
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += (pt.gravity ?? 0) * dt;
    }
    state.particles = state.particles.filter((pt) => pt.life > 0);
    for (const f of state.floats) {
      f.life -= dt;
      f.y -= 26 * dt;
    }
    state.floats = state.floats.filter((f) => f.life > 0);
    for (const c of state.clouds) {
      c.x += c.speed * dt;
      if (c.x > FIELD.width + 90) c.x = -90;
    }
    if (state.messageT > 0) state.messageT -= dt;

    state.score = (state.day - 1) * 100 + state.stats.gathered * 2 + state.stats.killed * 15 + state.stats.crafted * 5;
    return events;
  }

  reset();
  return { state, reset, step, setMessage, nearFire, canAfford, nearestResource, nearestOfKind, craft: tryCraft, eat: tryEat };
}
