# Emberfall — Survive the Night

[![make.fun](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/ardimakefun/best-survival-game-20261130-2200/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/ardimakefun/best-survival-game-20261130-2200/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)

Emberfall is a 2D survival game made for the [best survival game bounty on make.fun](https://make.fun/bounty/best-survival-game-20261130-2200). You are dropped in a clearing with nothing but the daylight ahead of you — how many nights can you last?

## How it plays

Each day runs on a full day/night cycle. While the sun is up you roam the clearing and gather what you need: wood from the trees, stone from the rocks, and berries, fiber and mushrooms from the undergrowth. What you gather feeds the crafting bench — six recipes in all:

- **Campfire** — light and warmth for the night
- **Torch** — carried light you take with you
- **Stone axe** — gather twice as fast, hit twice as hard
- **Shelter** — rest inside to heal
- **Cooked meal** — berries and meat, cooked over the fire
- **Roast meat** — meat from the hunt, roasted at the campfire

When darkness falls the wolves come out. They hunt you, keep their distance from firelight, and flee when dawn breaks. Eating keeps hunger at bay; hunger and health are both tracked on screen, and a night spent without food or fire is a short one. Your best run is saved, so every attempt is a new chance to beat it.

## Controls

- **WASD** — move
- **E** — gather
- **Click** — attack
- **1–6** — craft
- **Q / X** — eat (or click the inventory)
- **P** — pause

## Running it

Static HTML5 and JavaScript, no network requests, no dependencies. Serve it locally:

```sh
node serve.ts
```

then open http://localhost:8080 in a desktop browser.
