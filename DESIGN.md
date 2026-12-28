# Robot game (name TBD)

A mobile-friendly game where the player pilots a robot, battles other robots,
and upgrades by taking parts from defeated enemies.

## MVP decisions

- **Combat:** semi-real-time.  Weapons charge on timers, and the player chooses
  targets as they become ready.
- **Major components:** can be targeted individually.  They can be salvaged only
  if they are still intact at the end of the fight.
- **Minor components and resources:** drop randomly (e.g. fuel, basic
  ammunition).
- **Power:** hard cap on what can be equipped at the same time.
- **Heat:** builds up during combat, with increasing penalties as it rises.

## Assumptions to confirm

- **Structure:** roguelike runs.  Short runs of escalating fights, starting over
  after a loss.
- **Platform:** web app in TypeScript, playable in a mobile browser.

## Future ideas

- **Weight:** a third equipment limit, with increasing penalties to dodging and
  speed as the robot gets heavier.
- **App store release:** wrap the web app for Android and iOS.
