# Robot game (name TBD)

A mobile-friendly game where the player pilots a robot, battles other robots,
and upgrades by taking parts from defeated enemies.

## Design goals

- **Improvisation over optimization:** the player should keep adapting to the
  parts they have and the damage they take.  No single loadout should last a
  whole run.

## MVP decisions

- **Combat:** semi-real-time.  Weapons charge on timers, and the player chooses
  targets as they become ready.
- **Major components:** can be targeted individually.  They can be salvaged only
  if they are still intact at the end of the fight.
- **Minor components and resources:** drop randomly (e.g. fuel, basic
  ammunition, scrap).
- **Power:** hard cap on what can be equipped at the same time.
- **Heat:** builds up during combat, with increasing penalties as it rises.

### Damage

Structural integrity (SI) is the robot's overall health.  A robot is defeated
when its SI reaches zero.  The same rules apply to the player and to enemies.

- **Frame hits:** deal heavy SI damage, but do not harm major components.
- **Component hits:** damage the component, and also deal a small amount of SI
  damage.
- **Component loss:** a component with no health left stops working and can no
  longer be targeted.  Losing any component has a real effect.  For example,
  losing a radiator speeds up heat buildup, and losing a generator slows weapon
  charging.
- **Weapon specialties:** some weapons are better against components, and others
  are better against the frame.
- **Frame as equipment:** the frame can be upgraded, and sets maximum SI.

The intended choice is speed and loot against safety.  Attacking the frame wins
faster and keeps the loot intact, while attacking components weakens the enemy
sooner.

### Repairs

- **Lasting damage:** the player's SI and component damage carry over between
  fights.
- **Disabled components:** the player's components are disabled at zero health,
  not destroyed, and can be repaired.
- **Scrap:** a minor resource that is spent on repairs.
- **Diminishing returns:** each repair to the same component is less effective
  than the last, until it cannot be repaired at all.  This pushes the player to
  replace worn parts with salvaged ones.  SI repairs do not have diminishing
  returns.

### Salvage and spares

- **Salvaged condition:** salvaged components keep the damage they took in the
  fight.
- **Spares:** the player can carry a limited number of spare components.
- **Swapping during a fight (tentative):** the player can swap in a spare during
  a fight, but it takes time, so it is a risk.

## Assumptions to confirm

- **Structure:** roguelike runs.  Short runs of escalating fights, starting over
  after a loss.
- **Platform:** web app in TypeScript, playable in a mobile browser.

## Open questions

- How do diminishing repairs work?  Proposal: each repair permanently lowers the
  component's maximum health.
- How do we stop a damaged robot from falling further and further behind?
  Proposals: every fight offers at least one usable replacement part, and the
  player has a basic built-in weapon that cannot be disabled.
- How many spares can the player carry?
- What is the cost of swapping during a fight, besides time?

## Future ideas

- **Weight:** a third equipment limit, with increasing penalties to dodging and
  speed as the robot gets heavier.  The frame could set this limit.
- **App store release:** wrap the web app for Android and iOS.
