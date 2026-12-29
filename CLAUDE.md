# Salvage Rights

## Versions

The version of the game has the form `vMAJOR.PATCH`, such as `v1.0`.  Players see
it in the About dialog.  It is set in `src/version.ts`, and nowhere else.

Before you commit a change, decide which kind it is:

- **Bug fix:** add 1 to PATCH.  For example, `1.0` becomes `1.1`.
- **Any other change that players can notice**, such as new content, balance,
  text, looks, or controls: add 1 to MAJOR, and set PATCH to 0.  For example,
  `1.1` becomes `2.0`.
- **No change that players can notice**, such as documentation, tests, scripts, or
  a cleanup of the code: keep the version.

If a commit has more than one kind of change, use the first of these that applies:
MAJOR, PATCH, no change.

The numbers are whole numbers, not decimals, so `1.10` comes after `1.9`.

When you change the version, also set `releaseDate` in the same file to the
current date.  Include both in the same commit as the change itself, because every
push to `master` releases the game.
