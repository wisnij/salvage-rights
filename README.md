# Robot game (name TBD)

A mobile-friendly robot combat game.  The current version is a prototype of a
single fight.  See [DESIGN.md](DESIGN.md) for the design.

## Development

Requires Node.js 22.12 or later.

- `npm install`: install the dependencies.
- `npm run dev`: start a local server.  Add `-- --host` to open the game from a
  phone on the same network.
- `npm test`: run the tests.
- `npm run build`: build the site into `dist/`.

The combat rules and their numbers are in `src/fight.ts`, and the robots are in
`src/robots.ts`.
