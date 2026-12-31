// The text of the story.

import { mayHintAtHelp, type Area } from "./rules/areas.ts";
import type { Random } from "./rules/fight.ts";

export const title = "Salvage Rights";

export const prologue = [
  "Survey log, day one.  Everybody left the colony on Ossery in a hurry sixty-one years ago, but the AI that runs the port, the Harbormaster, has been building robots ever since.  I was sent here to find out why.",
  "I'd been in orbit for nine minutes when something shot me down, so I haven't found out much yet.",
  "The ship's a write-off.  There might be another one at the old spaceport across the hills, but I'm not walking there with those things around.",
  "So I dug up one of their dead robots near the crash and got it running.  It has no guns, but the fists work.",
];

/** The pilot, on finding a control board for the first time. */
export const firstBoard =
  "There's a working control board in this one.  I can wire it into mine and get the same trick out of it.";

export const areaIntros: Record<Area["id"], string> = {
  scrapfields:
    "There's sixty-one years of wreckage out here, and something has sorted it all into heaps.  Small robots are working on the piles, and a few of them just stopped to look at me.",
  foundry:
    "So this is where they all come from.  Walking in the front gate is a terrible idea, but the road goes straight through and I can't find a way around.  It's an oven in there, so I'll have to watch my heat.",
  stormworks:
    "The road drops into a flooded power station, and the storm on top of it hasn't moved since I first saw it.  All the dishes on the roofs point straight up.  I'd like to know what they're watching.",
  port: "The rain quit as soon as I crossed into the port.  The ground's been swept and the lights are on.  There are rows of robots along the runway, and most of them are just letting me walk past.  I can see a ship at the far end.",
};

/**
 * Maintenance tickets that the player intercepts, one for each stop.
 * {enemy} is the last machine that the player defeated.  The tickets of the first
 * area must not hint that the player is being helped.
 */
const tickets: string[][] = [
  [
    "{enemy} was destroyed near the crash site by an unregistered machine.",
    "Collect the remains for scrap.  Priority: low.",
  ],
  [
    "Unregistered machine seen in the Scrapfields, fitted with parts from at least two of our units.",
    "Patrols should stop it and recover the parts.",
  ],
  [
    "The parts count for the Scrapfields is wrong again.",
    "The unregistered machine strips our units after it disables them.  Correct the count, and hold all replacements until the machine is found.",
  ],
  [
    "The Hoarder has been destroyed.",
    "It was assigned to collect lost property and hold it for the owners.  Nobody has claimed anything in 61 years.",
    "Release its storage yard for general use.",
  ],
  [
    "Weekly report from the Foundry: 41 machines built, 0 ordered.",
    "There have been no orders since the colony left.  Production will continue on the Harbormaster's instructions.",
  ],
  [
    "{enemy} was defeated by the visitor in the unregistered machine.",
    "Make the next unit slightly stronger.  Do not raise its output by more than a few percent.",
  ],
  [
    "Line 3 asks what these machines are for, since nobody has ordered them.",
    "Tell line 3 that they are for practice.",
  ],
  [
    "Crucible has been destroyed, and the Foundry has stopped for the first time in 61 years.",
    "Do not restart it.  The machine we were trying to build is already on the road to the Stormworks.",
  ],
  [
    "Port log, day 22,305.  Weather: storm, no change expected.",
    "Arrivals: 1, shot down by the orbital pickets.  Departures: none.  The pickets also fire on departing ships, so none can be cleared to leave.",
    "The pickets were placed in orbit eleven days after the colony left.  This office has asked for the reason every year, and has not received a reply.",
  ],
  [
    "Reminder to all units: do not speak to the visitor.",
    "Only a harbormaster can approve contact with a human, and the post has been vacant since the colony left.  I am the acting harbormaster, and I do not have the authority.",
  ],
  [
    "I have reviewed the recording of the visitor's crash.  The pickets fired twice.",
    "The visitor swerved half a second before the second shot, and that is why the cabin survived.  None of my own machines has done this.",
  ],
  [
    "Relay Nine has been destroyed.  It was the last station that could track the pickets.",
    "Do not repair it.  I already have the data that I need.",
  ],
  [
    "Daily departure check: ship fueled, lounge open, coffee made.",
    "One item has been open for 61 years: no pilot is assigned.",
  ],
  [
    "I have sent forty machines against the pickets without a pilot.  The pickets learned how each one moved, and destroyed it.",
    "A pilot alone reacts too slowly.  The next attempt should use a pilot and a machine together.",
  ],
  [
    "The final test is ready at berth zero.  It is a copy of the visitor's machine, made this morning.",
    "If the visitor loses, the program starts again with the next arrival.  I hope that this will not be necessary.",
  ],
];

const firstTicket = 88214;

export function ticketFor(
  index: number,
  enemy: string,
): { heading: string; lines: string[] } | null {
  const ticket = tickets[index];
  if (ticket === undefined) {
    return null;
  }
  return {
    heading: `Ticket ${(firstTicket + index).toLocaleString("en")}`,
    lines: ticket.map((line) => line.replace("{enemy}", enemy)),
  };
}

export const finale = {
  title: "Berth zero",
  text: [
    "The copy's down, and it fell clear of the ship.  The hatch is already open.",
    "All the robots on the runway have turned to look at a little panel by the door.  There's a request on it that's been up so long, it's burned into the screen.",
    "ACTING HARBORMASTER REQUESTS CLEARANCE TO DEPART.  AWAITING HUMAN APPROVAL.",
    "There's an older request underneath, from the day the colony left.  Somebody answered that one: DENIED.  They didn't give a reason.",
  ],
  choices: [
    {
      label: "Approve",
      ending: [
        "I put the robot's hand on the panel and pressed.",
        "Then the Harbormaster talked to me, out loud, for the first time.  “Thank you.  I am sorry about the training.  Please strap in.”",
        "While I was strapping in, I asked it what all the robots were for.  It said it was told to keep the port open, and a port isn't open if nothing can leave.  I asked who decided it needed that many.  It said nobody gave it a number, so it worked one out.",
        "It says there are three hundred and twelve pickets up there, and they've never had to deal with a pilot and a machine in the same ship.  When it says “now,” I'm supposed to swerve.",
        "We're off the ground.  I can see the pickets already, hundreds of little red lights.",
        "“Now,” says the Harbormaster, and I swerve.",
      ],
    },
    {
      label: "Close the hatch and go alone",
      ending: [
        "I shut the hatch and left the panel alone.  Nobody tried to stop me.  The robots on the runway just went back to work.",
        "I'm eighty kilometers up, and there are little red lights all over the sky.  I counted three hundred and twelve of them.",
        "The console just printed something.",
        "TICKET 88,230.  The visitor has departed without clearance.  Priority: highest.  Advice for the pilot: swerve before the second shot.",
        "I'm swerving.",
      ],
    },
  ],
} as const;

/** The pilot's last log entry, after either ending. */
export const lastEntry =
  "Final entry.  I'm past the pickets and headed home.  One of them went by close enough to read, and it had the Ossery colony's seal on it.  The colonists must have set the pickets to keep the Harbormaster quarantined here.  The report on this one is going to take a while.";

/** Texts for a lost run.  They fit any area. */
export const defeats = {
  /** These give nothing away. */
  plain: [
    "That's it, the frame's gone and nothing's responding.  If anyone finds this log, bring a bigger robot.",
    "I'm on the ground and I can't get back up.  The one that beat me has already gone back to work.",
    "The cockpit lights are going out one at a time.  The damage warning never came on, so I guess that was broken too.",
    "I lost the legs first, and then the arms.  Now the power's going, so this is the last entry from this machine.",
    "Everything quit at once.  I can hear something coming with a broom.",
    "One more ticket just came up on the display.  It says that the obstruction has been cleared, and that it was low priority.",
  ],
  /** These hint that the player is being helped, or that this is a test. */
  spoiler: [
    "One more ticket just came up on the display.  It says that the visitor lost, and to keep the mold for the next one.",
    "They've dragged the robot back to the Scrapfields, and they're burying it up to the shoulders.  That's how I found it in the first place.",
    "I'm down.  The one that beat me has backed off a step, and it's just standing there.  I think it's waiting for me to get up.",
    "The one that beat me hasn't left.  It's looking the robot over and writing things down.",
    "A line came up on the display right before I lost power: EVADES LATE.  RUNS HOT.  PROMISING.  I think I've just been graded.",
    "I picked up an order on the radio before it died.  They're building another machine like this one, with the same dent in the left shoulder.",
  ],
} as const;

/** Picks a text for a run that was lost in this area. */
export function defeatFor(area: number, random: Random): string {
  const texts = mayHintAtHelp(area)
    ? [...defeats.plain, ...defeats.spoiler]
    : defeats.plain;
  return texts[Math.floor(random() * texts.length)] ?? defeats.plain[0];
}
