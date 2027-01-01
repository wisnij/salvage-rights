# Salvage Rights

![Two robots shooting at each other in a desert full of wrecks](docs/header.jpg)

A mobile-friendly robot combat game.  Defeat hostile machines, take their parts,
and walk your robot across a planet to the last spaceport.  See
[DESIGN.md](DESIGN.md) for the design, which includes story spoilers.

Lovingly vibe-coded with Claude.

**Play it at <https://wisnij.github.io/salvage-rights/>.**

## Development

Requires Node.js 22.18 or later.

- `npm install`: install the dependencies.
- `npm run dev`: start a local server.  Add `-- --host` to open the game from a
  phone on the same network.
- `npm run check`: check the types.
- `npm test`: run the tests.
- `npm run simulate`: play many runs with simulated players of three skill
  levels, to check the balance.  Add `-- 500 expert hard` to choose the number of
  runs, the skill, and the difficulty.  `scripts/people.ts` describes the players.
- `npm run targets`: check the balance targets in `DESIGN.md`.  This uses almost all
  processor cores, for about a minute on a fast computer.
- `npm run compare -- <file>`: compare recorded fights of real players with the
  simulated players.  See [Debug log](#debug-log).
- `npm run header`: render the image at the top of this file again, for example
  after a change to the graphics.  This needs Chrome or Chromium.  If it is not
  found, set `CHROME` to its path.
- `npm run build`: build the site into `dist/`.

Every push to `master` runs the checks and tests, and then deploys the game to
GitHub Pages.

## Debug log

The game can record what a player does in fights, such as when they fire, evade, and
vent.  This shows whether the simulated players behave like real ones.

The log is off unless `VITE_DEBUG_LOG` is `on` when the game is built or started:

```sh
VITE_DEBUG_LOG=on npm run dev -- --host
```

The About window then has a "Save debug log" button, which downloads the log.  Until
then, the log stays in the browser, and the game does not send it anywhere.

GitHub Pages gets the game without the log.  To change that, edit `VITE_DEBUG_LOG` in
`.github/workflows/deploy.yml`.

## Code

- `src/rules/`: the game rules and their numbers, without any interface.  Parts
  are in `parts.ts`, enemies in `enemies.ts`, combat in `fight.ts`, and prices and
  upgrades in `run.ts`.
- `src/scene/`: the 3D graphics, which use three.js.
- `src/ui/`: the screens and the controls during a fight.
- `src/story.ts`: the story text.
- `src/audio.ts`: the synthesized sounds.
- `src/debugLog.ts`: the debug log.
- `src/version.ts`: the version number and its release date.  See
  [CLAUDE.md](CLAUDE.md) for when to change them.
- `src/main.ts`: connects everything.
- `public/licenses.txt`: the licenses of three.js and the font, which the About
  window links to.  Update it when these change.

In a fight, a keyboard also works: 1 to 9 attack a target or tear it off, E evades,
V vents, R rushes a weapon, and P pauses.

## License

Copyright (C) 2026 Jim Wisniewski

This program is free software: you can redistribute it and/or modify it under the
terms of the GNU Affero General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY
WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A
PARTICULAR PURPOSE.  See the [GNU Affero General Public License](LICENSE.md) for
more details.

The B612 font in `src/fonts/` is not part of this.  It is copyright 2012 The B612
Project Authors, under the [SIL Open Font License](src/fonts/OFL.txt).
