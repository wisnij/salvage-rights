# Salvage Rights

## Versions

The version of the game has the form `vMAJOR.MINOR`, such as `v1.0`.  Players see
it in the About dialog.  It is set in `src/version.ts`, and nowhere else.

Before you commit a change, decide which kind it is:

- **Change to the game mechanics**, such as the rules, the balance, or what parts
  and enemies do: add 1 to MAJOR, and set MINOR to 0.  For example, `1.1` becomes
  `2.0`.
- **Bug fix, purely cosmetic change to the UI or the styling, or change to the story
  or other text:** add 1 to MINOR.  For example, `1.0` becomes `1.1`.
- **Change that does not affect the game itself**, such as documentation, tests,
  scripts, or a cleanup of the code: keep the version.

If a commit has more than one kind of change, use the first of these that applies:
MAJOR, MINOR, no change.

A branch counts as one release.  Change the version only once for the whole branch,
compared with `master`, and use the first of these that applies to any of its commits.
For example, a branch from `1.9` with several changes to the game mechanics becomes
`2.0`.  Merge it with a merge commit, and set `releaseDate` to the date of the merge.

The numbers are whole numbers, not decimals, so `1.10` comes after `1.9`.

When you change the version, also set `releaseDate` in the same file to the
current date.  Include both in the same commit as the change itself, because every
push to `master` releases the game.

Every commit on `master` that changes the version gets an annotated tag with the name
of the version, such as `v1.0`.  For a branch, tag the merge commit, not the commit on
the branch that changed the version.  Push the tag together with `master`:

```sh
git tag -a v1.0 -m "Salvage Rights v1.0"
git push --atomic origin master v1.0
```

## Pictures of the game

Mute the sound whenever a script or a test opens the game in a browser, such as to
make a screenshot or the header image.  Otherwise, the sounds play on the computer
of the person who runs it.  For Chrome and Chromium, use the `--mute-audio` option.
