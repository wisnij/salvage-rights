# Robot game (name TBD)

A mobile-friendly game where the player pilots a robot, battles other robots,
and upgrades by taking parts from defeated enemies.

## Design goals

- **Improvisation over optimization:** the player should keep adapting to the
  parts they have and the damage they take.  No single loadout should last a
  whole run.
- **Rising difficulty:** fights start easy and get harder over time.
- **No grinding:** upgrades are the parts that an enemy visibly has, not random
  drops.  The player should have no reason to fight weak enemies repeatedly.

## MVP decisions

- **Platform:** web app in TypeScript with plain HTML and CSS, playable in a
  mobile browser.  There is no game engine.
- **Combat:** semi-real-time.  Weapons charge on timers, and the player chooses
  targets as they become ready.
- **Major components:** can be targeted individually.  They can be salvaged only
  if they are still intact at the end of the fight.
- **Minor components and resources:** drop randomly (e.g. fuel, basic
  ammunition, scrap).
- **Starting weapon:** the player starts with only a punch, and takes their first
  weapon from an enemy.  The punch is built in, so it cannot be disabled.
  Enemies can punch too, so an enemy without weapons is still a threat.
- **Power:** hard cap on what can be equipped at the same time.
- **Heat:** builds up during combat, with increasing penalties as it rises.  High
  heat slows weapon charging, and very high heat also damages SI.  The player can
  see how much heat each weapon adds and where the penalties start, so they can
  choose when to hold fire.
- **First enemy:** weak, with two or three salvageable components, so that one
  mistake does not leave a new player with nothing.

### Run structure

- **Roguelike runs:** a run is eight fights, ending in a boss.  After a loss, the
  player starts over.  Eight is a starting value to adjust in playtesting.
- **Choice of opponent:** between fights, the player picks one of two or three
  opponents, and can see their components before choosing.
- **Always forward:** every choice moves the run forward.  The player cannot go
  back or repeat a fight, so they cannot farm weak enemies for scrap.

### Major components

| Component | What it does | Effect when lost |
|---|---|---|
| Weapon (up to two) | Attacks on a timer | That attack is gone |
| Generator | Sets the power cap | Weapons charge more slowly |
| Radiator | Removes heat | Heat builds up faster |
| Legs | Give a chance to dodge | The robot is easier to hit |
| Sensors | Improve accuracy against components | About half of shots at components miss completely |

The player starts with a basic frame, generator, and legs, and finds the rest.

### Damage

Structural integrity (SI) is the robot's overall health.  A robot is defeated
when its SI reaches zero.  Each component has its own durability.  The same
damage rules apply to the player and to enemies.

- **Frame hits:** deal heavy SI damage, but do not harm major components.
- **Component hits:** damage the component, and also deal a small amount of SI
  damage.
- **Stray shots:** a shot at a component has a small chance to hit the frame
  instead.
- **Component loss:** a component with zero durability stops working and can no
  longer be targeted.  Each loss has the effect listed under "Major components".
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
  "patched".  Patching restores half of its maximum durability.  If a patched
  component reaches zero durability again, it is destroyed.  This pushes the
  player to replace worn parts with salvaged ones.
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

## Open questions

### Salvage and equipment

- How many components can the player take after a win?  Proposal: as many as they
  can equip or carry as spares.  The rest are broken down for scrap.
- How does the player get a new frame?  An enemy is defeated when its frame fails,
  so its frame cannot be salvaged intact.  Proposal: the player can rebuild a
  defeated enemy's frame for a large amount of scrap.
- How does the power cap work?  Proposal: each component except the generator
  uses power, and the generator sets the total.  The cap applies only when
  equipping, so losing the generator during a fight does not shut parts down.
- What makes one component better than another of the same type?  Proposal: a few
  models of each type with clear trade-offs, not only higher numbers.

### Resources and progress

- What are fuel and ammunition for?  Proposal: leave them out of the MVP, so that
  scrap is the only resource.
- Does anything carry over between runs?  Proposal: nothing in the MVP.

### Battle mechanics (on hold)

- How do we show the effect of a shot's heat without making the player do
  arithmetic?  Proposal: replace the number with a preview on the heat bar, which
  shows where the selected weapon would take it.  Weapons that would cross a
  penalty mark change colour.

## Future ideas

- **Other choices between fights:** sometimes offer an option that is not a normal
  fight, such as a random encounter or a risky shortcut.
- **Weight:** a third equipment limit, with increasing penalties to dodging and
  speed as the robot gets heavier.  The frame could set this limit.  Spares count
  towards the weight.
- **Partial repairs:** let the player repair components that are damaged but not
  disabled.
- **Boss swaps:** a boss could be an exception to the rule that enemies cannot
  swap components.
- **App store release:** wrap the web app for Android and iOS.
