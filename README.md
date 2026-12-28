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
- **Accounts:** the first account created becomes the admin. Admins can make others admin, give a new password to someone who forgot theirs, and block players.
- **Published maps:** players publish the maps they build, and an admin accepts or rejects each one. Accepted maps are played in everyone's matches. All others stay with their maker, for training. Admins also switch maps on and off.
- **Statistics:** numbers for every plan, practice runs, and a full report after each match.

Players have an account with a name and a password. Careers, maps and accounts are kept in the game's database, so you can go on with your career on any device.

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

**Create your own account first: the first account is the admin.**

The database is one [SQLite](https://sqlite.org) file, `data/game.db`, which stays out of git. Nothing needs to be installed for it. A copy for each of the last seven days is in `data/backups`. While developing, `npm run dev` uses a separate database in `data-dev`.

If an admin forgets their password, this gives them a new one:

```sh
node server/password.ts <player name>
```

The game server only listens on your own computer. To let others play, put it behind a web server with HTTPS that passes on the `Host`, `X-Forwarded-For` and `X-Forwarded-Proto` headers.

## Tests

```sh
npm run check
npm test
```

`npm test` plays hundreds of simulated matches to check that the game is balanced, so it takes a minute or two.

`node shot.mjs <url> <folder>` plays through the main screens in Microsoft Edge, saves pictures, and reports any errors. It creates an account, so start a server with a data folder of its own for it: `node serve.mjs dist 4330 data-dev`.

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
| `serve.mjs`, `server/api.ts` | The game server, and what it answers |
| `server/db.ts`, `server/accounts.ts`, `server/maps.ts` | The database, accounts and careers, and published maps |
| `src/net.ts`, `src/cloud.ts`, `src/community.ts`, `src/engine/share.ts` | Talking to the server, saving careers, and publishing maps |
| `src/main.ts`, `src/account.ts`, `src/admin.ts`, `src/tactics.ts`, `src/mappage.ts`, `src/mapeditor.ts`, `src/market.ts` | Screens |
