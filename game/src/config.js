// Emberfall — Survive the Night. Every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the top 96 px are a sky band
// (sun/moon, stars, clouds) and the ground below it is where the game happens.
// The renderer scales the logical area to the window, so no rule below depends
// on the screen size.

export const FIELD = { width: 1280, height: 720, skyH: 96, groundTop: 108, groundBottom: 704, groundLeft: 16, groundRight: 1264 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** One full day, in seconds: day 60, dusk 15, night 35, dawn 10. */
export const DAY_LENGTH = 120;
export const PHASES = [
  { name: 'day', from: 0, to: 60 },
  { name: 'dusk', from: 60, to: 75 },
  { name: 'night', from: 75, to: 110 },
  { name: 'dawn', from: 110, to: 120 },
];

export const PLAYER = {
  radius: 16,
  speed: 175,
  sprint: 265,
  gatherRange: 52,
  attackRange: 66,
  attackArc: 1.9, // radians, either side of facing
  swingTime: 0.28,
  swingCooldown: 0.4,
  hurtInvulnerable: 0.7,
  pickupRange: 30,
};

export const VITALS = {
  maxHealth: 100,
  maxHunger: 100,
  hungerDrainDay: 0.42, // per second
  hungerDrainNight: 0.62,
  hungerDrainSprint: 0.35, // extra while sprinting
  starveDps: 2.5, // health lost per second at 0 hunger
  regenFed: 0.45, // per second while hunger > 55
  regenNearFire: 1.6, // per second while hunger > 55 and near fire/shelter
  berryHunger: 12,
  mealHunger: 45,
  mealHeal: 10,
  roastHunger: 30,
  shroomHunger: 6,
};

export const WOLF = {
  radius: 15,
  speed: 148,
  speedPerDay: 6,
  maxSpeed: 178,
  hp: 3,
  bite: 11,
  biteCooldown: 1.15,
  biteRange: 36,
  spawnInterval: 13, // seconds between spawns during the night
  fleeAtDawn: true,
};

export const GATHER = {
  tree: { hits: 3, yield: 3, item: 'wood', regrow: 70 },
  rock: { hits: 4, yield: 3, item: 'stone', regrow: 80 },
  bush: { hits: 2, yield: 2, item: 'berry', regrow: 45 },
  fiber: { hits: 1, yield: 2, item: 'fiber', regrow: 30 },
  shroom: { hits: 1, yield: 1, item: 'shroom', regrow: 55 },
};

export const WORLD_GEN = {
  trees: 14,
  rocks: 8,
  bushes: 8,
  fiber: 9,
  shrooms: 6,
  pond: { x: 1075, y: 600, rx: 135, ry: 58 },
};

/** Crafting recipes, in HUD order. cost is paid from the inventory. */
export const RECIPES = [
  { key: '1', id: 'fire', name: 'Campfire', cost: { wood: 5, stone: 3 }, needsFire: false, place: true, hint: 'Light + warmth' },
  { key: '2', id: 'torch', name: 'Torch', cost: { wood: 2, fiber: 1 }, needsFire: false, place: false, hint: 'Carried light' },
  { key: '3', id: 'axe', name: 'Stone Axe', cost: { wood: 3, stone: 2 }, needsFire: false, place: false, hint: 'Gather 2x · hit 2x' },
  { key: '4', id: 'shelter', name: 'Shelter', cost: { wood: 8, fiber: 4 }, needsFire: false, place: true, hint: 'Rest to heal' },
  { key: '5', id: 'meal', name: 'Cooked Meal', cost: { berry: 2, meat: 1 }, needsFire: true, place: false, hint: 'needs campfire' },
  { key: '6', id: 'roast', name: 'Roast Meat', cost: { meat: 1 }, needsFire: true, place: false, hint: 'needs campfire' },
];

export const ITEMS = {
  wood: { name: 'Wood', color: '#8a5a2b' },
  stone: { name: 'Stone', color: '#9aa3ad' },
  berry: { name: 'Berry', color: '#e5484d' },
  fiber: { name: 'Fiber', color: '#c9b458' },
  meat: { name: 'Meat', color: '#d97b6c' },
  shroom: { name: 'Mushroom', color: '#e8e3d8' },
  meal: { name: 'Cooked Meal', color: '#f2a541' },
  roast: { name: 'Roast Meat', color: '#b4552d' },
};

export const PALETTE = {
  grass: '#6f9e46',
  grassDark: '#5d8a3a',
  grassLight: '#82b357',
  dirt: '#8a6b42',
  dirtLight: '#a5855a',
  pond: '#3f7fa8',
  pondDeep: '#2c5f82',
  skyDayTop: '#5fb2ef',
  skyDayBottom: '#cfeefb',
  skyDuskTop: '#7a4a8f',
  skyDuskBottom: '#ff9a5c',
  skyNightTop: '#070d24',
  skyNightBottom: '#1c2a55',
  skyDawnTop: '#8f6bb0',
  skyDawnBottom: '#ffb37a',
  panel: 'rgba(16, 20, 28, 0.72)',
  panelBorder: 'rgba(255, 255, 255, 0.16)',
  text: '#f2f4f0',
  muted: '#b9c2b2',
  health: '#e5484d',
  healthBg: '#3a1d1d',
  hunger: '#f2a541',
  hungerBg: '#3a2c14',
  fire: '#ff9a3c',
  nightTint: 'rgba(8, 12, 42, 0.52)',
  duskTint: 'rgba(122, 60, 30, 0.20)',
  dawnTint: 'rgba(255, 170, 90, 0.12)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'emberfall.best';
export const BEST_DAYS_KEY = 'emberfall.bestDays';
