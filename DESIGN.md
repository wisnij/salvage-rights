# Salvage Rights

A mobile-friendly game where the player pilots a salvaged robot across a hostile
planet, battles other robots, and rebuilds with parts taken from the ones they
defeat.

## Design goals

- **Fun first:** every fight should have moments of timing, risk, and spectacle.
- **Improvisation over optimization:** the player should keep adapting to the
  parts they have and the damage they take.  No single loadout should last a
  whole run.
- **Rising difficulty:** fights start easy and get harder over time.
- **No grinding:** upgrades are the parts that an enemy visibly has, not random
  drops.  Every choice moves the run forward, so there is nothing to farm.
- **No arithmetic:** the interface shows what an action will do.  The player
  should not have to work it out in the middle of a fight.

## Technology

Web app in TypeScript, playable in a mobile browser.  The interface is plain HTML
and CSS.  Graphics use three.js, with models built from simple shapes in code.
Sounds are synthesized.  There are no art or audio files.

The game rules do not depend on the interface or the graphics, so they can be
tested and simulated on their own.

## Combat

Combat is semi-real-time.  Weapons charge on timers.  When one is ready, the
player taps part of the enemy to fire it.

### Structural integrity and components

Structural integrity (SI) is the robot's overall health.  A robot is defeated
when its SI reaches zero.  Each component has its own durability.

- **Frame hits:** deal heavy SI damage, but do not harm components.
- **Component hits:** damage the component, and deal a small amount of SI damage.
- **Component loss:** a component with zero durability is destroyed for good.

| Component | What it does | Effect when lost |
|---|---|---|
| Weapon | Attacks on a timer | That attack is gone |
| Generator | Sets the power cap | Weapons charge more slowly |
| Radiator | Removes heat | Heat builds up faster, and venting is weak |
| Legs | Allow dodging and evading | No dodging or evading |
| Sensors | Improve accuracy against components | Many shots at components miss |
| Module | A special ability, such as a shield | The ability is gone |

The player always has a punch, which cannot be destroyed.  Enemies have one too.

### Timing

- **Enemies aim before they fire.**  The player sees which weapon is aiming, what
  it is aimed at, and how long is left.
- **Evade:** for a moment, every shot misses the robot.  It adds heat and needs
  working legs.  Good timing against a big shot is worth a lot.
- **Interrupt:** hitting a weapon knocks back its charge.  If the weapon was
  aiming, the shot is canceled.
- **Vent:** quickly removes heat, but weapons do not charge while venting.
- **Swap:** replace a component with a spare during a fight.  The slot is offline
  until the swap finishes, and a new weapon arrives uncharged.  Swapping out a
  component that is nearly destroyed can save it for a later repair, but it can
  still be hit until the swap finishes.

### Heat

Firing builds heat.  High heat slows charging, and very high heat also damages SI.
At maximum heat, the robot shuts down until it cools, and takes extra damage.

A weapon can always be fired, even if that causes a shutdown.  The heat bar
previews where the selected weapon would take it, and weapons that would cross a
limit change color.

### Damage types and defenses

| Type | Strength | Weakness |
|---|---|---|
| Kinetic | Reliable, low heat | Small hits are absorbed by armor |
| Thermal | Heats the target | Halved by reflective coating |
| Blast | Splashes onto other components | Damages parts worth salvaging |
| Shock | Drains weapon charge, strong against shields | Low damage |

- **Armor** removes a fixed amount from every hit, so heavy hits work best.
- **Shields** absorb damage and recharge when they are not hit for a while.

## The run

A run passes through four areas.  Each area has several stops and ends with a
boss.  At each stop, the player picks one of three options: normal enemies, a
tougher enemy with better parts, or an encounter.  They can see an enemy's
components before choosing.  After a loss, the player starts over.  Nothing
carries over between runs.  Progress is saved between stops, so leaving a fight
starts that stop again.

| Area | Setting | Enemies | Local rule |
|---|---|---|---|
| The Scrapfields | Desert of wrecks | Light scavengers | None |
| The Foundry | Molten metal and smoke | Armored, use heat | Everyone cools more slowly |
| The Stormworks | Flooded power station | Fast, shielded, use shock | Lightning strikes the hotter robot |
| The Port | Clean, bright, and orderly | Precise, mixed weapons | Enemy components slowly repair |

### Difficulty

The player picks Easy, Normal, or Hard at the start of a run, and it stays the same
until the run ends.  Normal is the reference for all numbers.  Difficulty changes
the enemies: their SI, the damage they deal, how long they aim before they fire,
and how long they wait between attacks.  Hard also hides the hint about how to
defeat each enemy.  The player's robot, the parts, and the prices do not change.

Easy should let a new player finish a run, so enemies deal only 60% of their normal
damage.  The simulated novice wins about 90% of runs on Easy.

## Between fights

- **Salvage:** enemy components that survive the fight can be taken, and keep the
  damage they took.  The player can take as many as they can equip or carry as
  spares.  The rest become scrap.
- **Scrap is the only resource.**  It pays for repairs and for frame upgrades, so
  the two compete.
- **Repairs:** SI can be repaired any number of times.  A damaged component can
  be repaired once, to full durability.  The price is 60% of its scrap value,
  multiplied by the share of durability that is missing.  It is then marked as
  patched, and cannot be repaired again.  The player has to decide whether to
  repair early, or to wait and risk losing the component.
- **Power:** the generator sets the total, and other components use some of it.
  The cap applies only when equipping, so losing the generator during a fight does
  not shut parts down.
- **Slots:** each component stays in its own slot, such as one hand.  A change to
  one slot does not move the components in the others.  A new component goes into
  the slot of the one that it replaces, or into the first empty slot.
- **Frame upgrades:** the player keeps one frame for the whole run, and improves
  it with scrap: more SI, armor, a third weapon mount, a second module bay, and
  another spare slot.
- **Trade-offs:** components of the same type differ in character, not only in
  strength.

## Story

A survey pilot is shot down over Ossery, an abandoned colony where an AI, the
Harbormaster, has been building robots for unknown reasons.  The pilot repairs a
broken-down robot and walks toward the old spaceport to escape.

The story is told through the places the player passes, and through maintenance
tickets that they intercept between fights.  Nothing in the first area may hint that
the player is being helped.  The hints start in the second area, and get clearer
from there.

The pilot's survey log tells everything that the pilot sees: the prologue, the areas,
the events, and the endings.  It is in the first person, informal, and practical.  The
tickets are the Harbormaster's, and are plain and formal.  The descriptions of enemies
are plain facts, because the pilot has not met them yet.

**Spoiler:** the Harbormaster did not shoot down the ship.  The orbital pickets
did, and they destroy anything that arrives or leaves.  The Harbormaster was
ordered to keep the port open until someone came back, and it is not allowed to
launch a ship or speak to a human without clearance.  It has been building
opponents, each a little harder, to train a pilot and a machine good enough to
get past the pickets.  The parts the player finds were left for them.

From the third area on, hints suggest that the pickets are a blockade to keep the
Harbormaster on Ossery, and that it is a risk to let it leave.  The game never
confirms this.  It also never says why the colonists left, or whether either ending
is the right choice.

## Future ideas

- **Weight:** a third equipment limit, with increasing penalties to dodging and
  speed as the robot gets heavier.  Spares count toward the weight.
- **App store release:** wrap the web app for Android and iOS.
