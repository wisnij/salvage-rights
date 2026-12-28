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
- **Starting weapon:** the player starts with only a punch, and takes their first
  weapon from an enemy.  The punch is built in, so it cannot be disabled.
- **Power:** hard cap on what can be equipped at the same time.
- **Heat:** builds up during combat, with increasing penalties as it rises.

### Damage

Structural integrity (SI) is the robot's overall health.  A robot is defeated
when its SI reaches zero.  Each component has its own durability.  The same
damage rules apply to the player and to enemies.

- **Frame hits:** deal heavy SI damage, but do not harm major components.
- **Component hits:** damage the component, and also deal a small amount of SI
  damage.
- **Component loss:** a component with zero durability stops working and can no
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
- **Scrap:** a minor resource that is spent on repairs.
- **Patching:** when one of the player's components reaches zero durability, it
  is disabled, not destroyed.  It can be repaired once, and is then marked as
  "patched".  If a patched component reaches zero durability again, it is
  destroyed.  This pushes the player to replace worn parts with salvaged ones.
- **No partial repairs:** a component that is damaged but not disabled cannot be
  repaired.
- **Timing:** patching and SI repairs can only be done outside combat.
- **SI repairs:** there is no limit on how many times SI can be repaired.

### Salvage and spares

- **Salvaged condition:** salvaged components keep the damage they took in the
  fight.
- **No guaranteed salvage:** if no enemy components survive the fight, the player
  gets no replacement parts from it.
- **Spares:** the player has two spare slots, and each can hold any component.
  Two is a starting value to adjust in playtesting.
- **Swapping during a fight:** the player can swap in a spare, but it takes time.
  The slot is offline until the swap finishes, and a new weapon arrives
  uncharged.
- **Enemies:** do not have spares and cannot swap components.

## Assumptions to confirm

- **Structure:** roguelike runs.  Short runs of escalating fights, starting over
  after a loss.
- **Platform:** web app in TypeScript, playable in a mobile browser.

## Open questions

- How much durability does patching restore?  Proposal: half of the component's
  maximum.
- Does the first fight need special rules, so that a new player cannot destroy
  everything worth salvaging?  Proposal: a weak first enemy with two or three
  salvageable components.

## Future ideas

- **Weight:** a third equipment limit, with increasing penalties to dodging and
  speed as the robot gets heavier.  The frame could set this limit.  Spares count
  towards the weight.
- **Partial repairs:** let the player repair components that are damaged but not
  disabled.
- **Boss swaps:** a boss could be an exception to the rule that enemies cannot
  swap components.
- **App store release:** wrap the web app for Android and iOS.
