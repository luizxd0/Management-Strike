# Management Strike

A browser game about running a tactical shooter team. Sign players, train them, draw the tactics, and watch every match live from above as you climb from the Neighborhood to Tier S.

Teams and players are fictional. The built-in maps are Dust2, Inferno, Nuke, Train and Nuke II.

## What is in it

- **Your squad:** a new manager names a squad and its first six players, and picks their countries. No two players share a nickname or a full name.
- **Matches between managers:** play anyone's squad at any time, also when they are offline. The game server plays the match with the tactics both have saved, both can watch it, and it moves ratings, money and training.
- **Tiers:** every new squad starts in the Neighborhood, below Tier 4, and climbs with its rating: Tier 4 starts at 1100, Tier 3 at 1200, Tier 2 at 1300, Tier 1 at 1450 and Tier S at 1600. A squad that falls below a start drops again.
- **Market:** managers sell players to each other, and once a week each can bring in a new one.
- **Practice:** a league of 47 computer teams in six tiers, with a cup. Players learn there too, but only for practice. It has a rating of its own, brings no money, and can be started over at any time.
- **Live matches:** a 2D simulation seen from above, with line of sight, sound, recoil, reloading, dropped weapons, smokes, flashes, fire and a bomb.
- **Economy:** weapon prices, kill rewards, loss bonuses, armour and defuse kits.
- **Tactics editor:** draw routes, holding spots, grenades, and what happens after the plant, for the Terrorist and Counter-Terrorist sides and for eco rounds, then test them live.
- **Auto tactics:** picks a plan every round from your results, and from what it has seen of the opponent.
- **Five built-in maps**, each measured to be fair to both sides, and a **map editor** to build your own: up to three floors joined by stairs, high ground with ramps and ways underneath it, walls that players can walk under, boxes that players jump onto to get up, edges they can jump down from, windows they can climb through, materials for floors and walls, doors and windows, about 40 objects of any size, and a picture to trace. Players push doors open as they move. The yellow industrial doors in Nuke II can also be destroyed for the round by an HE grenade within three cells on the same floor. It can also check whether a map is fair.
- **Languages:** English and Brazilian Portuguese, chosen when creating an account or later under Settings, and kept with the account. English is the default.
- **Accounts.** Admins can make others admin, give a new password to someone who forgot theirs, and block players.
- **Wiping the game:** the first account can delete every other account and all squads, matches, tactics and player maps, under Admin, Players. It asks for the password, and saves a backup in `data/backups` first. The first account and the official maps stay.
- **Published maps:** players publish the maps they build, and an admin accepts or rejects each one. Accepted maps are played in everyone's matches, either with their maker's name on them or as official maps, which look just like the built-in ones. All others stay with their maker, for training. Admins also switch maps on and off, and can edit or delete the official ones. A deleted map can be brought back, or deleted for good. Dragging the maps on the Maps page changes their order for everyone.
- **Ranking:** the best squads and players of all managers, and of your practice league.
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

To keep a game running for players while you work on the source, publish it to a folder of its own. `node publish.mjs` copies the build to `live/`, together with the server and match code it belongs to, and `node serve.mjs live 4320` runs from that copy alone. Stop the server before you publish, and start it again afterwards.

Create your administrator account before opening registration to others.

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

## Built-in maps

The map definitions in `src/engine/arenas/` ship with the game. To regenerate Train from its 512 × 512 radar, run `node scripts/train.mjs` from the project root with the radar's path. The script checks the area shared by the traced floor and the radar divided by their union. It requires at least 98% overlap. Movement uses an 86 × 72 grid. The script checks routes and connectivity separately.

For the existing server with the three published versions of Dust2, Inferno and Nuke, `node scripts/promote-maps.ts data` performs a one-time migration. Run it with the server stopped. It backs up the database, verifies the published versions, transfers career references and retires the matching publications in one transaction. New installations already include those three maps.

## How the code is laid out

| Path | What it does |
| --- | --- |
| `src/engine/match.ts` | The match simulation |
| `src/engine/career.ts` | Tactics, practice league, player values and saves |
| `src/engine/club.ts` | Rules between managers: pay, ratings, tiers, limits and prices |
| `src/engine/versus.ts` | Matches between managers, and playing them again |
| `server/clubs.ts`, `server/referee.ts` | Squads, matches and the market on the game server |
| `src/engine/ranking.ts` | Ranking of teams and players |
| `src/engine/auto.ts` | Auto tactics: ratings, scouting and picking |
| `src/engine/gear.ts` | Weapons, prices and round money |
| `src/engine/maps.ts` | Maps, floors, line of sight and path finding |
| `src/engine/props.ts`, `src/engine/starters.ts` | Map objects and materials, and the maps to start from |
| `src/scene.ts`, `src/boom.ts`, `src/art.ts`, `src/mapart.ts`, `src/propart.ts` | Drawing |
| `serve.mjs`, `server/api.ts` | The game server, and what it answers |
| `publish.mjs`, `server/rev.ts` | Copies the build and its server code to `live/`, and tells versions of the match code apart |
| `server/db.ts`, `server/accounts.ts`, `server/maps.ts` | The database, accounts and careers, and published maps |
| `src/i18n.ts`, `src/pt.ts` | The languages. Every text on the screens goes through `tr`, and every new text needs a line in `src/pt.ts`: `tests/i18n.test.ts` lists the missing ones |
| `src/net.ts`, `src/cloud.ts`, `src/community.ts`, `src/engine/share.ts` | Talking to the server, saving careers, and publishing maps |
| `src/main.ts`, `src/account.ts`, `src/admin.ts`, `src/tactics.ts`, `src/mappage.ts`, `src/mapeditor.ts`, `src/market.ts`, `src/ranking.ts`, `src/rivals.ts` | Screens |
