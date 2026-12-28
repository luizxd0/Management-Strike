# Management Strike

A browser game about running a tactical shooter team. Sign players, train them, draw the tactics, and watch every match live from above as you climb from Tier 4 to Tier S.

All teams, players, maps and artwork are original.

## What is in it

- **Career:** 40 teams in five tiers, a cup, transfers, training, wages and sponsors.
- **Live matches:** a 2D simulation seen from above, with line of sight, sound, recoil, reloading, dropped weapons, smokes, flashes, fire and a bomb.
- **Economy:** weapon prices, kill rewards, loss bonuses, armour and defuse kits.
- **Tactics editor:** draw routes and grenades for attack, defence and eco rounds, then test them live.
- **Auto tactics:** picks a plan every round from your results, and from what it has seen of the opponent.
- **Three original maps**, each measured to be fair to both sides, and a **map editor** to build your own.
- **Statistics:** numbers for every plan, practice runs, and a full report after each match.

There is no server and no account. Your career is saved in your browser, and you can export it to a file.

## Run it

You need [Node.js](https://nodejs.org) 24 or newer.

```sh
npm install
npm run dev
```

To build it and serve the result on your own computer:

```sh
npm run build
node serve.mjs dist 4320
```

## Tests

```sh
npm run check
npm test
```

`npm test` plays hundreds of simulated matches to check that the game is balanced, so it takes a minute or two.

`node shot.mjs <url> <folder>` plays through the main screens in Microsoft Edge, saves pictures, and reports any errors.

## How the code is laid out

| Path | What it does |
| --- | --- |
| `src/engine/match.ts` | The match simulation |
| `src/engine/career.ts` | Seasons, money, training, transfers and saves |
| `src/engine/auto.ts` | Auto tactics: ratings, scouting and picking |
| `src/engine/gear.ts` | Weapons, prices and round money |
| `src/engine/maps.ts` | Maps, line of sight and path finding |
| `src/scene.ts`, `src/boom.ts`, `src/art.ts` | Drawing |
| `src/main.ts`, `src/tactics.ts`, `src/mapeditor.ts` | Screens |
