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
- **Fair results:** wins and losses should reflect the player's skill and choices.
  Chance plays a part in each fight, but a player who loses should not feel that bad
  luck decided it.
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

A fight has a rhythm: the enemy attacks, a good answer puts it off balance, and the
player uses that moment to do damage or to tear something off.

### Structural integrity and components

Structural integrity (SI) is the robot's overall health.  A robot is defeated
when its SI reaches zero, apart from the last stand below.  Each component has its own durability.

- **Frame hits:** deal heavy SI damage, but do not harm components.
- **Component hits:** damage the component, and deal a small amount of SI damage.
- **Component loss:** a component with zero durability is destroyed for good.

| Component | What it does | Effect when the player loses it | Effect when an enemy loses it |
|---|---|---|---|
| Weapon | Attacks on a timer | That attack is gone | The same |
| Generator | Sets the power cap | Weapons charge more slowly | All its weapons also lose their charge |
| Radiator | Removes heat | Heat builds up faster, and venting is weak | It also heats up at once |
| Legs | Allow dodging and evading | No dodging or evading | It also falls, which puts it off balance |
| Sensors | Improve accuracy against components | Many shots at components miss | It also aims more slowly |
| Module | A special ability, such as a shield | The ability is gone | The same |

The player always has a punch, which cannot be destroyed.  Enemies have one too.  It is
weak while they have a weapon, and strong when they have none left, so that a disarmed
enemy is still dangerous.

A robot without working legs cannot walk up to the other one.  It shoots its fist or its saw
out on a cable instead, or a clamp if it has no fist.  Only the picture is different: the
damage and the timing stay the same.

### Timing

- **Enemies aim before they fire.**  The player sees which weapon is aiming, what
  it is aimed at, and how long is left.
- **Evade:** for a moment, every shot misses the robot.  It adds heat and needs
  working legs.  A ring closes on the place that will be hit, and the button turns
  yellow when an evade is safe.
- **Interrupt:** hitting a weapon knocks back its charge.  If the weapon was
  aiming, the shot is canceled.
- **Vent:** quickly removes heat, but weapons do not charge while venting.
- **Swap:** replace a component with a spare during a fight.  The slot is offline
  until the swap finishes, and a new weapon arrives uncharged.  Swapping out a
  component that is nearly destroyed can save it for a later repair, but it can
  still be hit until the swap finishes.

### Off balance

An enemy that is **off balance** cannot act, and hits on its frame do half again as much
damage.  This never happens to the player.  These things put an enemy off balance:

- **A perfect evade**, in the last moment before the hit.  The button turns white.  It
  also gives back the heat of the evade and half of its cooldown.
- **An interrupt** of a weapon that is aiming, for a shorter time.
- **The loss of its legs.**
- **Steam:** venting while very hot.
- **The answer to its trick.**

After a perfect evade or an interrupt has put it off balance, these two do not work again
for a few seconds, so the player cannot keep it there all the time.  The other causes
always work.

### Tearing off components

- **From an enemy that is off balance**, one tap tears off a component that is loose.  It
  is loose at half durability or less, or if it was hit while the enemy was off balance.
- **The fist and the saw** tear off a component instead of destroying it, at any time.

A weapon goes into an empty slot, fully charged.  If there is none, the player holds it
in place of the fist for two or three shots.  Other components help at once: a
generator readies all weapons, a radiator removes all heat, legs ready the evade, and a
module repairs some SI.  After a win, everything that was torn off is salvage.  The
price is that a torn component is usually worn, while one that was never hit is as good
as new.

An enemy that is off balance and nearly defeated can be finished off with one tap on its
frame.

### Guarding

When two attacks in a row hit the same spot, the enemy **guards** it: further hits there do
half damage until the player hits another spot.  This applies to the frame and to each
component, and a shield shows it.  An enemy that is off balance cannot guard.  So no single
target is always the best one.  The first fight of a run does not have this rule.

### Rush

A weapon that is at least half charged can be made ready at once.  This costs heat, and
less if it is nearly charged.  It lets the player use a short chance, and makes heat a
choice instead of only a limit.

### Tricks

Every enemy except the simplest has one trick, and each trick has an answer.

| Trick | What happens | Answer |
|---|---|---|
| Locked shot | A heavy shot that cannot be evaded | Hit the weapon |
| Flurry | Three attacks in a row | Evade each one |
| Overload | When nearly defeated, its generator blows up | Hit the generator, then tear it off and throw it back |
| Playing dead | It collapses, and gets up with charged weapons | Hit it |

Each boss has an event instead:

- **The Hoarder** takes a weapon and uses it.  The player can evade, or tear it back.
- **Crucible** pours molten metal.  Hits on its frame heat it until it chokes.
- **Relay Nine** calls a storm that strikes the hotter robot.
- **Berth Zero** is a copy of the player's robot, with the same components, and evades
  and aims as often as the player did.  It gets up once after it is defeated.

### Last stand

Once in each fight, a player at zero SI gets six more seconds, with no heat and fast
weapons.  If the enemy is defeated in this time, the player goes on with 10 SI.  If both
robots reach zero together, the player wins in the same way.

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
components and its control board before choosing.  After a loss, the player starts over.  Nothing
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
the enemies: their SI, the damage they deal, how fast their weapons charge, how long they
aim before they fire, how long they wait between attacks and tricks, and how long they
keep their balance.  It also changes how exact a perfect evade must be.  The parts and the
prices do not change.

On Hard, enemies can also aim one more weapon at the same time, and they evade more
often.  Hard hides the hint about how to defeat each enemy.

**Balance targets:** each difficulty is made for one skill level.  The simulated player of
that level should win this share of runs, give or take 5 points:

| Difficulty | Player | Wins |
|---|---|---|
| Easy | Novice | 85% |
| Normal | Average | 75% |
| Hard | Expert | 50% |

Varied play should also be the best play.  An average player who always follows one plan,
such as keeping the same weapons or only shooting at weapons, should not win more often on
Normal than one who varies.

`npm run targets` checks all of this.  Run it after each change to the balance.
Other combinations of player and difficulty are useful to compare, but have no targets.

**The simulated players** differ mainly in what they know.  Each run has a new person, who
has or has not learned each lesson, such as that a loose component only comes off an enemy
that is off balance.  A person without a lesson does what a new player would believe to be
right.  How fast and how reliably they react is separate from that.  They only use what is
on the screen, or what a person could remember.  `scripts/people.ts` has all the numbers.

Most of these numbers are estimates.  Only a few come from a real player, and only from
one, in a run on Normal and a run on Hard.  So a missed target can mean that the players
are wrong, and not the balance.  Do not change the players only to meet a target.  The
debug log records real players, and `npm run compare` shows the differences.  The README
explains both.

**Timing limits:** the reaction times of the simulated players are estimates too, so they
do not prove that a person can keep up.  These limits apply to every difficulty:

- A shot is announced at least 1 second before it hits.
- The window for a perfect evade is at least 0.4 seconds.

## Between fights

- **Salvage:** enemy components that survive the fight can be taken, and keep the
  damage they took.  The player can take as many as they can equip or carry as
  spares.  The rest become scrap.
- **Fresh weapons:** a weapon that the player just took does 50% more damage in its first
  two fights.  So changing weapons is worth trying, but keeping a favorite still
  works.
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
- **Control boards:** each enemy carries a board that changes a rule for the player, such
  as shots that fly back after a perfect evade.  Boards of the same family work well
  together, so a run can become a build.  The robot has two slots for them, and the
  player can buy two more.  Boards can also be kept as spares, in the same slots as
  components, and changed between fights.  The rest become scrap.  Each boss of the first
  three areas has a special one.
- **Frame upgrades:** the player keeps one frame for the whole run, and improves
  it with scrap: more SI, armor, a third weapon mount, a second module bay,
  more slots for control boards, and more spare slots.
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
Harbormaster on Ossery, and that it is a risk to let it leave.  In both endings, the
pilot sees the colony's seal on a picket, and concludes that the colonists set up the
blockade.  Only a pilot who approves the departure hears from the Harbormaster why it
built so many robots.  The game never says why the colonists wanted the blockade, why
they left, or whether either ending is the right choice.

## Future ideas

- **Weight:** a third equipment limit, with increasing penalties to dodging and
  speed as the robot gets heavier.  Spares count toward the weight.
- **App store release:** wrap the web app for Android and iOS.
