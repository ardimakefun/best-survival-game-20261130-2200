// Emberfall's renderer: one canvas, everything drawn procedurally (no images, no
// network). The sky band at the top shows the sun/moon arc and the time of day;
// the ground below it is the world; at night a darkness layer is punched with
// light around the player, the campfire and the shelter. HUD panels sit on top.
import { FIELD, FONT, GATHER, ITEMS, PALETTE, RECIPES, VITALS } from './config.js';
import { phaseAt } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** HUD hit-boxes, exported so main.js can route mouse clicks to craft buttons. */
export const HUD = {
  craftButtons: [], // {id, x, y, w, h}
  invBar: { x: 0, y: 0, w: 0, h: 0 },
  craftBar: { x: 0, y: 0, w: 0, h: 0 },
};

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a, b, t) {
  const ca = hexRgb(a);
  const cb = hexRgb(b);
  return `rgb(${ca.map((v, i) => Math.round(v + (cb[i] - v) * t)).join(',')})`;
}
function clamp(v, lo, hi) {
  return Math.min(Math.max(v, lo), hi);
}

export function createRenderer(canvas) {
  canvas.width = FIELD.width;
  canvas.height = FIELD.height;
  const ctx = canvas.getContext('2d');
  const dark = document.createElement('canvas');
  dark.width = FIELD.width;
  dark.height = FIELD.height;
  const dctx = dark.getContext('2d');

  function skyColors(state) {
    const t = state.time;
    if (state.phase === 'day') return [PALETTE.skyDayTop, PALETTE.skyDayBottom, 0];
    if (state.phase === 'dusk') {
      const k = (t - 60) / 15;
      return [mix(PALETTE.skyDayTop, PALETTE.skyNightTop, k), mix(PALETTE.skyDayBottom, PALETTE.skyNightBottom, k), k];
    }
    if (state.phase === 'night') return [PALETTE.skyNightTop, PALETTE.skyNightBottom, 1];
    const k = (t - 110) / 10;
    return [mix(PALETTE.skyNightTop, PALETTE.skyDayTop, k), mix(PALETTE.skyNightBottom, PALETTE.skyDayBottom, k), 1 - k];
  }

  function drawSky(state) {
    const [top, bottom, nightK] = skyColors(state);
    const g = ctx.createLinearGradient(0, 0, 0, FIELD.skyH);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FIELD.width, FIELD.skyH);
    // Stars at night.
    if (nightK > 0.05) {
      for (const s of state.stars) {
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(state.time * 1.5 + s.tw));
        ctx.globalAlpha = nightK * tw;
        ctx.fillStyle = '#e8ecff';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // Sun by day, moon by night, both low on the horizon at dusk/dawn.
    const t = state.time;
    if (state.phase === 'day' || state.phase === 'dusk') {
      const k = clamp(t / 60, 0, 1);
      const x = 120 + k * (FIELD.width - 240);
      const y = 78 - Math.sin(k * Math.PI) * 52;
      const glow = ctx.createRadialGradient(x, y, 4, x, y, 46);
      glow.addColorStop(0, 'rgba(255, 236, 160, 0.9)');
      glow.addColorStop(1, 'rgba(255, 236, 160, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 46, y - 46, 92, 92);
      ctx.fillStyle = '#ffdf6b';
      ctx.beginPath();
      ctx.arc(x, y, 20, 0, Math.PI * 2);
      ctx.fill();
    }
    if (state.phase === 'night' || state.phase === 'dusk' || state.phase === 'dawn') {
      const k = state.phase === 'night' ? clamp((t - 75) / 35, 0, 1) : state.phase === 'dusk' ? 0.02 : 0.98;
      const x = 120 + k * (FIELD.width - 240);
      const y = 74 - Math.sin(k * Math.PI) * 46;
      ctx.globalAlpha = state.phase === 'night' ? 1 : 0.85;
      ctx.fillStyle = '#f4f1de';
      ctx.beginPath();
      ctx.arc(x, y, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(190, 195, 210, 0.7)';
      ctx.beginPath();
      ctx.arc(x - 5, y - 3, 3.5, 0, Math.PI * 2);
      ctx.arc(x + 6, y + 5, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    // Clouds drift across the sky band.
    for (const c of state.clouds) {
      ctx.fillStyle = state.phase === 'night' ? 'rgba(120, 130, 170, 0.5)' : 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 42 * c.s, 12 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x + 26 * c.s, c.y + 3, 28 * c.s, 10 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x - 26 * c.s, c.y + 4, 24 * c.s, 9 * c.s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Birds by day.
    if (state.phase === 'day') {
      ctx.strokeStyle = 'rgba(40, 50, 60, 0.7)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i += 1) {
        const bx = ((state.time * 22 + i * 420) % (FIELD.width + 120)) - 60;
        const by = 26 + i * 14 + Math.sin(state.time * 2 + i * 2) * 4;
        ctx.beginPath();
        ctx.moveTo(bx - 8, by);
        ctx.quadraticCurveTo(bx - 3, by - 5, bx, by);
        ctx.quadraticCurveTo(bx + 3, by - 5, bx + 8, by);
        ctx.stroke();
      }
    }
    // Horizon line.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fillRect(0, FIELD.skyH - 2, FIELD.width, 2);
  }

  function drawGround(state) {
    const g = ctx.createLinearGradient(0, FIELD.skyH, 0, FIELD.height);
    g.addColorStop(0, PALETTE.grass);
    g.addColorStop(1, PALETTE.grassDark);
    ctx.fillStyle = g;
    ctx.fillRect(0, FIELD.skyH, FIELD.width, FIELD.height - FIELD.skyH);
    // Grass patches.
    for (let i = 0; i < 26; i += 1) {
      const px = ((i * 197.3) % 1240) + 20;
      const py = FIELD.groundTop + ((i * 89.7) % 580);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(0, 0, 0, 0.07)' : 'rgba(255, 255, 255, 0.05)';
      ctx.beginPath();
      ctx.ellipse(px, py, 46 + (i % 5) * 12, 20 + (i % 3) * 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Dirt clearing at the campsite.
    ctx.fillStyle = PALETTE.dirt;
    ctx.beginPath();
    ctx.ellipse(FIELD.width / 2, 430, 120, 66, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.dirtLight;
    ctx.beginPath();
    ctx.ellipse(FIELD.width / 2, 430, 92, 48, 0, 0, Math.PI * 2);
    ctx.fill();
    // Pond.
    const pond = { x: 1075, y: 600, rx: 135, ry: 58 };
    ctx.fillStyle = '#c9b183';
    ctx.beginPath();
    ctx.ellipse(pond.x, pond.y, pond.rx + 10, pond.ry + 8, 0, 0, Math.PI * 2);
    ctx.fill();
    const pg = ctx.createRadialGradient(pond.x, pond.y, 10, pond.x, pond.y, pond.rx);
    pg.addColorStop(0, PALETTE.pond);
    pg.addColorStop(1, PALETTE.pondDeep);
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.ellipse(pond.x, pond.y, pond.rx, pond.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i += 1) {
      const sx = pond.x - 70 + i * 55 + Math.sin(state.time * 1.2 + i * 2) * 8;
      ctx.beginPath();
      ctx.ellipse(sx, pond.y - 12 + i * 12, 26, 5, 0, 0, Math.PI);
      ctx.stroke();
    }
    // Decor: tufts, flowers, pebbles.
    for (const d of state.decor) {
      if (d.kind === 'tuft') {
        ctx.strokeStyle = '#4e7a30';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let b = -1; b <= 1; b += 1) {
          ctx.moveTo(d.x + b * 4, d.y);
          ctx.lineTo(d.x + b * 6, d.y - 9 - Math.abs(b) * -2);
        }
        ctx.stroke();
      } else if (d.kind === 'flower') {
        ctx.fillStyle = d.seed > 0.5 ? '#e86a92' : '#f2e394';
        ctx.beginPath();
        ctx.arc(d.x, d.y - 4, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#4e7a30';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y - 1);
        ctx.lineTo(d.x, d.y + 4);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#8b8f96';
        ctx.beginPath();
        ctx.ellipse(d.x, d.y, 5, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawResource(state, r) {
    const bob = Math.sin(state.time * 2 + r.seed * 9) * 0; // resources stand still
    void bob;
    if (r.kind === 'tree') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.beginPath();
      ctx.ellipse(r.x, r.y + 8, 26, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      if (r.left <= 0) {
        ctx.fillStyle = '#6b4423';
        ctx.fillRect(r.x - 11, r.y - 4, 22, 10);
        ctx.fillStyle = '#a8763e';
        ctx.fillRect(r.x - 11, r.y - 6, 22, 4);
        return;
      }
      ctx.fillStyle = '#6b4423';
      ctx.fillRect(r.x - 5, r.y - 6, 10, 22);
      const sway = Math.sin(state.time * 0.9 + r.seed * 7) * 2;
      ctx.fillStyle = '#2f6b2a';
      ctx.beginPath();
      ctx.arc(r.x + sway - 12, r.y - 22, 17, 0, Math.PI * 2);
      ctx.arc(r.x + sway + 12, r.y - 22, 17, 0, Math.PI * 2);
      ctx.arc(r.x + sway, r.y - 38, 19, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3f8a35';
      ctx.beginPath();
      ctx.arc(r.x + sway - 6, r.y - 28, 12, 0, Math.PI * 2);
      ctx.arc(r.x + sway + 8, r.y - 34, 10, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    if (r.kind === 'rock') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.beginPath();
      ctx.ellipse(r.x, r.y + 6, 22, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      if (r.left <= 0) {
        ctx.fillStyle = '#7d838c';
        ctx.beginPath();
        ctx.ellipse(r.x, r.y + 2, 14, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      ctx.fillStyle = '#8d939c';
      ctx.beginPath();
      ctx.moveTo(r.x - 20, r.y + 6);
      ctx.lineTo(r.x - 12, r.y - 16);
      ctx.lineTo(r.x + 4, r.y - 20);
      ctx.lineTo(r.x + 18, r.y - 6);
      ctx.lineTo(r.x + 14, r.y + 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#aab1ba';
      ctx.beginPath();
      ctx.moveTo(r.x - 12, r.y - 16);
      ctx.lineTo(r.x + 4, r.y - 20);
      ctx.lineTo(r.x + 2, r.y - 6);
      ctx.lineTo(r.x - 10, r.y - 4);
      ctx.closePath();
      ctx.fill();
      return;
    }
    if (r.kind === 'bush') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
      ctx.beginPath();
      ctx.ellipse(r.x, r.y + 6, 22, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2c5d24';
      ctx.beginPath();
      ctx.arc(r.x - 11, r.y - 4, 12, 0, Math.PI * 2);
      ctx.arc(r.x + 11, r.y - 4, 12, 0, Math.PI * 2);
      ctx.arc(r.x, r.y - 12, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e5484d';
      for (let i = 0; i < r.left; i += 1) {
        const bx = r.x - 10 + i * 10 + Math.sin(r.seed * 20 + i) * 4;
        ctx.beginPath();
        ctx.arc(bx, r.y - 10 + (i % 2) * 7, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    if (r.kind === 'fiber') {
      if (r.left <= 0) return;
      ctx.strokeStyle = '#c9b458';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let b = -2; b <= 2; b += 1) {
        ctx.moveTo(r.x + b * 4, r.y + 4);
        ctx.quadraticCurveTo(r.x + b * 7, r.y - 10, r.x + b * 9, r.y - 18 - Math.abs(b));
      }
      ctx.stroke();
      return;
    }
    if (r.kind === 'shroom') {
      if (r.left <= 0) return;
      for (let i = 0; i < 2; i += 1) {
        const mx = r.x - 6 + i * 12;
        ctx.fillStyle = '#efe8d8';
        ctx.fillRect(mx - 2, r.y - 6, 4, 8);
        ctx.fillStyle = '#d94f3d';
        ctx.beginPath();
        ctx.arc(mx, r.y - 6, 6.5, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(mx - 2, r.y - 9, 1.2, 0, Math.PI * 2);
        ctx.arc(mx + 2.5, r.y - 8, 1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawStructure(state, s) {
    if (s.kind === 'fire') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.beginPath();
      ctx.ellipse(s.x, s.y + 10, 30, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8d939c';
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(s.x + Math.cos(a) * 22, s.y + Math.sin(a) * 9, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#6b4423';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(s.x - 12, s.y + 4);
      ctx.lineTo(s.x + 12, s.y - 2);
      ctx.moveTo(s.x - 12, s.y - 2);
      ctx.lineTo(s.x + 12, s.y + 4);
      ctx.stroke();
      const fl = Math.sin(state.time * 13) * 2 + Math.sin(state.time * 29) * 1.2;
      const glow = ctx.createRadialGradient(s.x, s.y - 8, 4, s.x, s.y - 8, 70);
      glow.addColorStop(0, 'rgba(255, 170, 60, 0.55)');
      glow.addColorStop(1, 'rgba(255, 170, 60, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(s.x - 70, s.y - 78, 140, 140);
      ctx.fillStyle = '#ff6b35';
      ctx.beginPath();
      ctx.moveTo(s.x - 9, s.y + 2);
      ctx.quadraticCurveTo(s.x - 12, s.y - 16 - fl, s.x, s.y - 26 - fl);
      ctx.quadraticCurveTo(s.x + 12, s.y - 16 - fl, s.x + 9, s.y + 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffc46b';
      ctx.beginPath();
      ctx.moveTo(s.x - 5, s.y + 2);
      ctx.quadraticCurveTo(s.x - 6, s.y - 10 - fl, s.x, s.y - 16 - fl);
      ctx.quadraticCurveTo(s.x + 6, s.y - 10 - fl, s.x + 5, s.y + 2);
      ctx.closePath();
      ctx.fill();
      return;
    }
    // Shelter: an A-frame tent.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.ellipse(s.x, s.y + 12, 34, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c9a86a';
    ctx.beginPath();
    ctx.moveTo(s.x - 34, s.y + 12);
    ctx.lineTo(s.x, s.y - 34);
    ctx.lineTo(s.x + 34, s.y + 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#a5855a';
    ctx.beginPath();
    ctx.moveTo(s.x, s.y - 34);
    ctx.lineTo(s.x + 34, s.y + 12);
    ctx.lineTo(s.x + 10, s.y + 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#3a2a1a';
    ctx.beginPath();
    ctx.moveTo(s.x - 11, s.y + 12);
    ctx.lineTo(s.x, s.y - 12);
    ctx.lineTo(s.x + 11, s.y + 12);
    ctx.closePath();
    ctx.fill();
    if (state.phase === 'night' || state.phase === 'dusk') {
      const glow = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, 46);
      glow.addColorStop(0, 'rgba(255, 190, 90, 0.4)');
      glow.addColorStop(1, 'rgba(255, 190, 90, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(s.x - 46, s.y - 46, 92, 92);
    }
  }

  function drawWolf(state, w) {
    const run = Math.sin(w.runT * 14) * 5;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(w.x, w.y + 10, 20, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.rotate(w.face);
    ctx.fillStyle = '#3a3f4a';
    ctx.beginPath();
    ctx.ellipse(0, 0, 20, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tail.
    ctx.strokeStyle = '#2e323c';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-18, 0);
    ctx.quadraticCurveTo(-28, -6 - run * 0.4, -30, -12 - run * 0.5);
    ctx.stroke();
    // Legs.
    ctx.strokeStyle = '#2e323c';
    ctx.lineWidth = 3.5;
    for (const [lx, ly] of [[10, 7], [10, -7], [-10, 7], [-10, -7]]) {
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx + (ly > 0 ? run : -run) * 0.5, ly + 10);
      ctx.stroke();
    }
    // Head + ears + snout.
    ctx.fillStyle = '#434956';
    ctx.beginPath();
    ctx.arc(18, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(14, -8);
    ctx.lineTo(17, -16);
    ctx.lineTo(21, -8);
    ctx.moveTo(20, 8);
    ctx.lineTo(23, 16);
    ctx.lineTo(26, 8);
    ctx.fill();
    ctx.fillStyle = '#2e323c';
    ctx.beginPath();
    ctx.ellipse(27, 0, 6, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Eyes glow at night.
    ctx.fillStyle = state.phase === 'night' ? '#ff5b4d' : '#ffd166';
    ctx.beginPath();
    ctx.arc(w.x + Math.cos(w.face) * 20 - Math.sin(w.face) * 4, w.y + Math.sin(w.face) * 20 + Math.cos(w.face) * 4, 1.8, 0, Math.PI * 2);
    ctx.arc(w.x + Math.cos(w.face) * 20 + Math.sin(w.face) * 4, w.y + Math.sin(w.face) * 20 - Math.cos(w.face) * 4, 1.8, 0, Math.PI * 2);
    ctx.fill();
    if (w.hp < 3) {
      for (let i = 0; i < 3; i += 1) {
        ctx.fillStyle = i < w.hp ? '#e5484d' : 'rgba(255,255,255,0.3)';
        ctx.beginPath();
        ctx.arc(w.x - 10 + i * 10, w.y - 26, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawPlayer(state) {
    const p = state.player;
    const walk = p.moving ? Math.sin(state.time * 12) * 4 : 0;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 14, 15, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    if (p.hurtT > 0.35 && Math.floor(state.time * 14) % 2 === 0) {
      ctx.globalAlpha = 0.45; // hurt flicker
    }
    // Legs.
    ctx.strokeStyle = '#3a2e22';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(p.x - 5, p.y + 4);
    ctx.lineTo(p.x - 5 + walk * 0.5, p.y + 14);
    ctx.moveTo(p.x + 5, p.y + 4);
    ctx.lineTo(p.x + 5 - walk * 0.5, p.y + 14);
    ctx.stroke();
    // Body (rust-red tunic).
    ctx.fillStyle = '#b5503c';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - 2, 12, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7d3628';
    ctx.fillRect(p.x - 11, p.y + 2, 22, 4);
    // Head + hood.
    ctx.fillStyle = '#e8b98a';
    ctx.beginPath();
    ctx.arc(p.x, p.y - 18, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8a4a32';
    ctx.beginPath();
    ctx.arc(p.x, p.y - 20, 10, Math.PI * 0.95, Math.PI * 2.05);
    ctx.fill();
    // Eyes look where the player faces.
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(p.x + Math.cos(p.face) * 3.5 - Math.sin(p.face) * 3, p.y - 18 + Math.sin(p.face) * 3.5 + Math.cos(p.face) * 3, 1.3, 0, Math.PI * 2);
    ctx.arc(p.x + Math.cos(p.face) * 3.5 + Math.sin(p.face) * 3, p.y - 18 + Math.sin(p.face) * 3.5 - Math.cos(p.face) * 3, 1.3, 0, Math.PI * 2);
    ctx.fill();
    // Axe in hand, swinging.
    const swing = p.swingT > 0 ? Math.sin((1 - p.swingT / 0.28) * Math.PI) * 1.5 : 0;
    const armA = p.face + 0.5 + swing;
    const hx = p.x + Math.cos(armA) * 14;
    const hy = p.y - 4 + Math.sin(armA) * 14;
    ctx.strokeStyle = '#6b4423';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(p.x + Math.cos(p.face) * 8, p.y - 4 + Math.sin(p.face) * 8);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.fillStyle = p.axe ? '#c8ccd2' : '#9aa3ad';
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(armA);
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(10, -4);
    ctx.lineTo(10, 4);
    ctx.lineTo(0, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // Torch flame in the other hand.
    if (p.torch) {
      const tx = p.x - Math.cos(p.face) * 12;
      const ty = p.y - 6 - Math.sin(p.face) * 12;
      const fl = Math.sin(state.time * 15) * 1.5;
      const glow = ctx.createRadialGradient(tx, ty - 6, 2, tx, ty - 6, 34);
      glow.addColorStop(0, 'rgba(255, 180, 70, 0.6)');
      glow.addColorStop(1, 'rgba(255, 180, 70, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(tx - 34, ty - 40, 68, 68);
      ctx.fillStyle = '#ff9a3c';
      ctx.beginPath();
      ctx.moveTo(tx - 4, ty);
      ctx.quadraticCurveTo(tx - 5, ty - 9 - fl, tx, ty - 13 - fl);
      ctx.quadraticCurveTo(tx + 5, ty - 9 - fl, tx + 4, ty);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Gather progress ring over the target.
    const target = state.gatherTarget;
    if (target && state.gatherProgress > 0.02) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(target.x, target.y - 34, 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffe9a8';
      ctx.beginPath();
      ctx.arc(target.x, target.y - 34, 13, -Math.PI / 2, -Math.PI / 2 + state.gatherProgress * Math.PI * 2);
      ctx.stroke();
    } else if (target) {
      ctx.fillStyle = 'rgba(20, 24, 30, 0.8)';
      ctx.beginPath();
      ctx.arc(target.x, target.y - 34, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.font = 'bold 12px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('E', target.x, target.y - 33);
    }
  }

  function drawParticles(state) {
    for (const pt of state.particles) {
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const f of state.floats) {
      ctx.globalAlpha = clamp(f.life / f.maxLife, 0, 1);
      ctx.font = 'bold 14px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.lineWidth = 3;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawNight(state) {
    const k = state.phase === 'night' ? 0.55 : state.phase === 'dusk' ? 0.22 : state.phase === 'dawn' ? 0.12 : 0;
    if (k <= 0) return;
    dctx.clearRect(0, 0, FIELD.width, FIELD.height);
    dctx.globalCompositeOperation = 'source-over';
    dctx.fillStyle = `rgba(7, 11, 38, ${k})`;
    dctx.fillRect(0, FIELD.skyH, FIELD.width, FIELD.height - FIELD.skyH);
    dctx.globalCompositeOperation = 'destination-out';
    function hole(x, y, r) {
      const g = dctx.createRadialGradient(x, y, r * 0.25, x, y, r);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      dctx.fillStyle = g;
      dctx.beginPath();
      dctx.arc(x, y, r, 0, Math.PI * 2);
      dctx.fill();
    }
    const p = state.player;
    hole(p.x, p.y, p.torch ? 190 : 140);
    for (const s of state.structures) {
      if (s.kind === 'fire') hole(s.x, s.y, 250);
      else hole(s.x, s.y, 100);
    }
    ctx.drawImage(dark, 0, 0);
  }

  function bar(x, y, w, h, frac, color, bg) {
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h / 2);
    ctx.fill();
    if (frac > 0) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x, y, Math.max(h, w * clamp(frac, 0, 1)), h, h / 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h / 2);
    ctx.stroke();
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = PALETTE.panel;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawHUD(state, best) {
    const p = state.player;
    // Top-left: health + hunger.
    panel(12, 8, 296, 80);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 12px ' + FONT;
    ctx.fillText('❤ HEALTH', 24, 26);
    ctx.fillText('🍖 HUNGER', 24, 62);
    const lowHp = p.hp < 30;
    const lowHu = p.hunger < 25;
    const pulse = 0.6 + 0.4 * Math.sin(state.time * 6);
    bar(96, 18, 180, 15, p.hp / VITALS.maxHealth, lowHp ? `rgba(229,72,77,${pulse})` : PALETTE.health, PALETTE.healthBg);
    bar(96, 54, 180, 15, p.hunger / VITALS.maxHunger, lowHu ? `rgba(242,165,65,${pulse})` : PALETTE.hunger, PALETTE.hungerBg);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 12px ' + FONT;
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.ceil(p.hp)}`, 292, 26);
    ctx.fillText(`${Math.ceil(p.hunger)}`, 292, 62);
    ctx.textAlign = 'left';
    // Top-centre: day + clock.
    panel(490, 8, 300, 80);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 20px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText(`DAY ${state.day}`, 640, 28);
    ctx.font = '12px ' + FONT;
    ctx.fillStyle = PALETTE.muted;
    const phaseLabel = { day: 'Morning — gather & build', dusk: 'Dusk — light the fire', night: 'Night — wolves hunt', dawn: 'Dawn — you made it' }[state.phase];
    ctx.fillText(phaseLabel, 640, 48);
    // Day timeline: day | dusk | night | dawn segments with a marker.
    const tx = 510;
    const tw = 260;
    const ty = 66;
    ctx.fillStyle = '#7ec8f7';
    ctx.fillRect(tx, ty, tw * (60 / 120), 6);
    ctx.fillStyle = '#ff9a5c';
    ctx.fillRect(tx + tw * (60 / 120), ty, tw * (15 / 120), 6);
    ctx.fillStyle = '#1c2a55';
    ctx.fillRect(tx + tw * (75 / 120), ty, tw * (35 / 120), 6);
    ctx.fillStyle = '#ffb37a';
    ctx.fillRect(tx + tw * (110 / 120), ty, tw * (10 / 120), 6);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(tx + (state.time / 120) * tw, ty + 3, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Top-right: score + best.
    panel(972, 8, 296, 80);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '12px ' + FONT;
    ctx.textAlign = 'left';
    ctx.fillText('SCORE', 984, 26);
    ctx.fillText('BEST', 984, 62);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 20px ' + FONT;
    ctx.textAlign = 'right';
    ctx.fillText(String(state.score), 1256, 28);
    ctx.font = 'bold 14px ' + FONT;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(String(Math.max(best, state.score)), 1256, 62);
    ctx.textAlign = 'left';
    // Message toast.
    if (state.messageT > 0 && state.message) {
      ctx.globalAlpha = clamp(state.messageT, 0, 1);
      ctx.font = 'bold 15px ' + FONT;
      const mw = ctx.measureText(state.message).width + 32;
      panel((FIELD.width - mw) / 2, 100, mw, 32);
      ctx.fillStyle = PALETTE.text;
      ctx.textAlign = 'center';
      ctx.fillText(state.message, FIELD.width / 2, 117);
      ctx.textAlign = 'left';
      ctx.globalAlpha = 1;
    }
    // Inventory bar.
    const invKeys = ['wood', 'stone', 'berry', 'fiber', 'meat', 'shroom', 'meal', 'roast'];
    const slot = 46;
    const gap = 8;
    const invW = invKeys.length * slot + (invKeys.length - 1) * gap;
    const invX = (FIELD.width - invW) / 2;
    const invY = 596;
    HUD.invBar = { x: invX - 10, y: invY - 8, w: invW + 20, h: slot + 16 };
    panel(HUD.invBar.x, HUD.invBar.y, HUD.invBar.w, HUD.invBar.h);
    invKeys.forEach((key, i) => {
      const x = invX + i * (slot + gap);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.roundRect(x, invY, slot, slot, 8);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.stroke();
      drawItemIcon(key, x + slot / 2, invY + 16);
      ctx.fillStyle = PALETTE.text;
      ctx.font = 'bold 14px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillText(String(p.inv[key] ?? 0), x + slot / 2, invY + 38);
      ctx.textAlign = 'left';
    });
    // Craft bar.
    const bw = 118;
    const bh = 54;
    const craftW = RECIPES.length * bw + (RECIPES.length - 1) * gap;
    const craftX = (FIELD.width - craftW) / 2;
    const craftY = 650;
    HUD.craftBar = { x: craftX - 10, y: craftY - 8, w: craftW + 20, h: bh + 16 };
    HUD.craftButtons = [];
    panel(HUD.craftBar.x, HUD.craftBar.y, HUD.craftBar.w, HUD.craftBar.h);
    RECIPES.forEach((r, i) => {
      const x = craftX + i * (bw + gap);
      HUD.craftButtons.push({ id: r.id, x, y: craftY, w: bw, h: bh });
      const afford = canAffordLocal(state, r.cost) && !(r.needsFire && !nearFireLocal(state, p.x, p.y, 150))
        && !(r.id === 'torch' && p.torch) && !(r.id === 'axe' && p.axe);
      ctx.fillStyle = afford ? 'rgba(242, 201, 76, 0.22)' : 'rgba(255,255,255,0.06)';
      ctx.beginPath();
      ctx.roundRect(x, craftY, bw, bh, 8);
      ctx.fill();
      ctx.strokeStyle = afford ? '#f2c94c' : 'rgba(255,255,255,0.18)';
      ctx.lineWidth = afford ? 2 : 1;
      ctx.stroke();
      ctx.fillStyle = afford ? '#ffe9a8' : PALETTE.muted;
      ctx.font = 'bold 12px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillText(`${r.key} · ${r.name}`, x + bw / 2, craftY + 16);
      ctx.font = '11px ' + FONT;
      ctx.fillStyle = PALETTE.muted;
      const cost = Object.entries(r.cost).map(([k, v]) => `${v} ${ITEMS[k].name}`).join(' + ');
      ctx.fillText(cost, x + bw / 2, craftY + 34);
      ctx.fillText(r.needsFire ? 'needs campfire' : r.hint, x + bw / 2, craftY + 47);
      ctx.textAlign = 'left';
    });
    // Controls hint, bottom-left (the craft bar is centred, so this corner is free).
    ctx.fillStyle = 'rgba(242,244,240,0.65)';
    ctx.font = '11px ' + FONT;
    ctx.textAlign = 'left';
    ctx.fillText('WASD move · E gather · Click attack · 1–6 craft · P pause', 12, 716);
    ctx.textAlign = 'left';
    // Hurt flash.
    if (p.hurtT > 0.3) {
      const a = clamp((p.hurtT - 0.3) / 0.4, 0, 0.45);
      const vg = ctx.createRadialGradient(FIELD.width / 2, FIELD.height / 2, 260, FIELD.width / 2, FIELD.height / 2, 720);
      vg.addColorStop(0, 'rgba(229,72,77,0)');
      vg.addColorStop(1, `rgba(229,72,77,${a})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    }
  }

  function canAffordLocal(state, cost) {
    for (const k of Object.keys(cost)) if ((state.player.inv[k] ?? 0) < cost[k]) return false;
    return true;
  }
  function nearFireLocal(state, x, y, range) {
    for (const s of state.structures) if (s.kind === 'fire' && Math.hypot(x - s.x, y - s.y) <= range) return true;
    return false;
  }

  function drawItemIcon(key, x, y) {
    if (key === 'wood') {
      ctx.strokeStyle = '#8a5a2b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x - 8, y + 4);
      ctx.lineTo(x + 8, y - 4);
      ctx.stroke();
      ctx.fillStyle = '#c9a86a';
      ctx.beginPath();
      ctx.arc(x + 8, y - 4, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (key === 'stone') {
      ctx.fillStyle = '#9aa3ad';
      ctx.beginPath();
      ctx.moveTo(x - 8, y + 5);
      ctx.lineTo(x - 4, y - 6);
      ctx.lineTo(x + 6, y - 5);
      ctx.lineTo(x + 8, y + 5);
      ctx.closePath();
      ctx.fill();
    } else if (key === 'berry') {
      ctx.fillStyle = '#e5484d';
      ctx.beginPath();
      ctx.arc(x - 4, y, 4.5, 0, Math.PI * 2);
      ctx.arc(x + 4, y + 1, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (key === 'fiber') {
      ctx.strokeStyle = '#c9b458';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - 6, y + 6);
      ctx.lineTo(x - 6, y - 6);
      ctx.moveTo(x, y + 6);
      ctx.lineTo(x, y - 8);
      ctx.moveTo(x + 6, y + 6);
      ctx.lineTo(x + 6, y - 6);
      ctx.stroke();
    } else if (key === 'meat') {
      ctx.fillStyle = '#d97b6c';
      ctx.beginPath();
      ctx.ellipse(x, y, 8, 5.5, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#efe8d8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x + 7, y - 3);
      ctx.lineTo(x + 11, y - 6);
      ctx.stroke();
    } else if (key === 'shroom') {
      ctx.fillStyle = '#d94f3d';
      ctx.beginPath();
      ctx.arc(x, y - 2, 7, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#efe8d8';
      ctx.fillRect(x - 2, y - 2, 4, 6);
    } else if (key === 'meal') {
      ctx.fillStyle = '#f2a541';
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(x - 2, y - 2, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (key === 'roast') {
      ctx.fillStyle = '#b4552d';
      ctx.beginPath();
      ctx.ellipse(x, y, 8, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function overlay(title, lines, foot, best, bestDays) {
    ctx.fillStyle = 'rgba(8, 10, 18, 0.62)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    panel(FIELD.width / 2 - 330, 150, 660, 400);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffdf6b';
    ctx.font = 'bold 58px ' + FONT;
    ctx.fillText(title, FIELD.width / 2, 224);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '20px ' + FONT;
    let y = 268;
    for (const line of lines) {
      ctx.fillText(line, FIELD.width / 2, y);
      y += 30;
    }
    if (bestDays !== undefined) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '15px ' + FONT;
      ctx.fillText(`Best: ${bestDays} day${bestDays === 1 ? '' : 's'} survived · score ${best}`, FIELD.width / 2, y + 12);
      y += 30;
    }
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 17px ' + FONT;
    ctx.fillText(foot, FIELD.width / 2, 500);
    ctx.textAlign = 'left';
  }

  function draw(state, screen, best, bestDays) {
    ctx.clearRect(0, 0, FIELD.width, FIELD.height);
    drawSky(state);
    drawGround(state);
    // Draw order on the ground: drops, structures, resources, wolves, player, particles.
    for (const d of state.drops) {
      const bobY = Math.sin(state.time * 3 + d.x) * 2;
      ctx.fillStyle = '#d97b6c';
      ctx.beginPath();
      ctx.ellipse(d.x, d.y + bobY, 9, 6, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#efe8d8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(d.x + 8, d.y + bobY - 3);
      ctx.lineTo(d.x + 12, d.y + bobY - 6);
      ctx.stroke();
    }
    const sorted = [...state.resources].sort((a, b) => a.y - b.y);
    for (const s of state.structures) drawStructure(state, s);
    for (const r of sorted) drawResource(state, r);
    for (const w of state.wolves) drawWolf(state, w);
    drawPlayer(state);
    drawParticles(state);
    drawNight(state);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) drawHUD(state, best);
    if (screen === SCREEN_TITLE) {
      overlay('EMBERFALL', [
        'Survive the night — and the next, and the next.',
        'Gather wood, stone and berries by day.',
        'Build a campfire, raise a shelter, cook a meal.',
        'When the wolves come, stay in the light — or fight.',
        'WASD move · E gather · Click / Space attack · 1–6 craft',
      ], 'Press SPACE or click to start', best, bestDays);
    } else if (screen === SCREEN_PAUSED) {
      overlay('PAUSED', ['The forest waits for no one — except now.'], 'Press P or click to resume', best, bestDays);
    } else if (screen === SCREEN_OVER) {
      overlay('THE NIGHT TOOK YOU', [
        `You survived ${state.day} day${state.day === 1 ? '' : 's'} · score ${state.score}`,
        `${state.stats.gathered} gathered · ${state.stats.killed} wolves driven off · ${state.stats.crafted} crafted`,
        'Gather by day. Build before dusk. Eat before you starve.',
      ], 'Press SPACE or click to play again', best, bestDays);
    }
  }

  return { draw };
}
