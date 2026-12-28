# Management Strike

A browser game about running a tactical shooter team. Sign players, train them, draw the tactics, and watch every match live from above as you climb from the Neighborhood to Tier S.

All teams, players, maps and artwork are original.

## What is in it

- **Career:** 48 teams in six tiers, from the beginners of the Neighborhood to Tier S, a cup, transfers, training, wages and sponsors.
- **Live matches:** a 2D simulation seen from above, with line of sight, sound, recoil, reloading, dropped weapons, smokes, flashes, fire and a bomb.
- **Economy:** weapon prices, kill rewards, loss bonuses, armour and defuse kits.
- **Tactics editor:** draw routes, holding spots and grenades for the Terrorist and Counter-Terrorist sides and for eco rounds, then test them live.
- **Auto tactics:** picks a plan every round from your results, and from what it has seen of the opponent.
- **Three original maps**, each measured to be fair to both sides, and a **map editor** to build your own: up to three floors joined by stairs, high ground with ramps and ways underneath it, walls that players can walk under, boxes that players jump onto to get up, edges they can jump down from, windows they can climb through, materials for floors and walls, doors and windows, about 40 objects of any size, and a picture to trace. Closed doors stay shut until a player pushes them open. It can also check whether a map is fair.
- **Published maps:** players publish the maps they build, and an admin accepts or rejects each one. Accepted maps are played in everyone's matches. All others stay with their maker, for training. Admins also switch maps on and off.
- **Statistics:** numbers for every plan, practice runs, and a full report after each match.

There are no accounts. Your career is saved in your browser, and you can export it to a file. Only published maps are kept on the game server.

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

`serve.mjs` also keeps the published maps, in a `data` folder that stays out of git. The first start puts an admin password in `data/admin-password.txt`. Use it under Maps, Admin, and change it by editing the file. The game also runs from any plain web server, or with `npm run dev`, but then maps cannot be published.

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
| `src/engine/maps.ts` | Maps, floors, line of sight and path finding |
| `src/engine/props.ts`, `src/engine/starters.ts` | Map objects and materials, and the maps to start from |
| `src/scene.ts`, `src/boom.ts`, `src/art.ts`, `src/mapart.ts`, `src/propart.ts` | Drawing |
| `serve.mjs`, `server/maps.ts` | The game server: published maps and admin decisions |
| `src/community.ts`, `src/engine/share.ts` | Publishing maps, and getting the accepted ones |
| `src/main.ts`, `src/tactics.ts`, `src/mappage.ts`, `src/mapeditor.ts`, `src/market.ts` | Screens |
