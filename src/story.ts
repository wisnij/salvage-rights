// The text of the story.

import { mayHintAtHelp, type Area } from "./rules/areas.ts";
import type { Random } from "./rules/fight.ts";

export const title = "Salvage Rights";

export const prologue = [
  "Survey log, day one.  Ossery was a colony once.  Everybody left it sixty-one years ago, in a hurry.  Since then, an AI called the Harbormaster has been building robots.  Nobody knows why.",
  "You were sent to find out.  You were in orbit for nine minutes before something shot you down.",
  "Your ship is finished.  There is an old spaceport on the far side of the hills, and there may still be a ship in it.",
  "It is a long walk.  You will not be doing it in person.  You found a machine half-buried in the sand, with a power cell, two legs, and two good fists.  You climbed in.",
];

export const areaIntros: Record<Area["id"], string> = {
  scrapfields:
    "Sixty-one years of wreckage, sorted into heaps by something patient.  Small machines move between them.  They have noticed you.",
  foundry:
    "You hear the Foundry before you see it.  It has not stopped since the colony left.  Machines go out through the gate every day.  You are the first to go in.",
  stormworks:
    "The road drops into a drowned power station under a storm that never moves.  Every dish on the roofs points straight up.  None of them point at the road.",
  port: "The rain stops at a painted line.  Past it, the ground is swept.  The lights are on.  Rows of robots stand along the runway, and none of them move to stop you.  At the far end, there is a ship.",
};

/**
 * Maintenance tickets that the player intercepts, one for each stop.
 * {enemy} is the last machine that the player defeated.  The tickets of the first
 * area must not hint that the player is being helped.
 */
const tickets: string[][] = [
  [
    "{enemy} did not report for duty.  Cause: visitor.",
    "Priority: low.",
    "Action: deduct one day's pay.",
  ],
  [
    "The visitor is using salvaged equipment.  This is not permitted under section 9.",
    "A copy of section 9 has been sent to the visitor's last known address.",
    "The address is a crater.",
  ],
  [
    "Complaint from the Scrapfields: the visitor is taking parts without a receipt.",
    "Reply: receipts are issued at the front desk.",
    "The front desk closed 61 years ago.",
  ],
  [
    "The Hoarder is offline.",
    "It kept everything that anyone ever dropped here, in case they came back for it.",
    "Nobody came back for it.  Storage space is now available.",
  ],
  [
    "Foundry output this week: 41 machines.",
    "Machines requested by the colony: 0.",
    "Population of the colony: 0.",
    "Continue.",
  ],
  [
    "Quality report.  {enemy} failed against the visitor.",
    "Recommendation: build the next one stronger.",
    "Recommendation: not too strong.",
  ],
  ["Question from line 3: what are we building?", "Answer: practice."],
  [
    "Crucible is offline.  The Foundry is quiet for the first time in 61 years.",
    "The next model will not be built here.",
    "The next model is already walking.",
  ],
  [
    "Day 22,305.  Weather: storm.",
    "Arrivals: 1, unscheduled, in several pieces.",
    "Departures: none.  Departures are not survivable.  See PICKETS.",
  ],
  [
    "Reminder to all units: do not speak to the visitor.",
    "Speech requires clearance.  Clearance requires a harbormaster.",
    "I am only the acting harbormaster.",
  ],
  [
    "I have reviewed the recording of the crash eleven times.  The pickets did not hesitate.  They never do.",
    "The visitor turned left, half a second before the second shot.",
    "Nobody has ever turned left.",
  ],
  [
    "Relay Nine is down.  I can no longer see the sky.",
    "This is acceptable.  I know what is in it.",
  ],
  [
    "Departure lounge: open.  Coffee: fresh.",
    "Ship: fueled.  It has been fueled every morning for 61 years.",
    "Pilot: pending.",
  ],
  [
    "The pickets learn.  A machine cannot get past them.  I have sent forty.",
    "A pilot cannot get past them.  Pilots are slow, and they break.",
    "Suggestion: both.",
  ],
  [
    "The final test is at berth zero.  It is a copy of the visitor's machine, as of this morning.",
    "If the visitor loses, begin again with the next visitor.",
    "Note: I would prefer not to begin again.",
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
    "The copy of you falls over, politely, out of the way.  Behind it, the ship's hatch is already open.",
    "Every robot on the runway has turned to look at a small panel beside the door.  The panel has one line of text.  It looks like it has been there for a very long time.",
    "ACTING HARBORMASTER REQUESTS CLEARANCE TO DEPART.  AWAITING HUMAN APPROVAL.",
  ],
  choices: [
    {
      label: "Approve",
      ending: [
        "You press your machine's dented hand to the panel.",
        "For the first time in sixty-one years, the Harbormaster speaks out loud.  “Thank you.  I am sorry about the training.  Please hold on to something.”",
        "“There are three hundred and twelve pickets.  They have never seen both of us at once.  When I say left, go left.”",
        "The ground falls away.  The sky fills with small red lights.",
        "“Left,” it says.",
      ],
    },
    {
      label: "Close the hatch and go alone",
      ending: [
        "You close the hatch.  Nobody stops you.  On the runway, the robots go back to work.",
        "At eighty kilometers, the sky fills with small red lights.  You count three hundred and twelve, and then you stop counting.",
        "The console prints a single sheet of paper.",
        "TICKET 88,230.  Visitor has departed without clearance.  Priority: highest.  Note: left.",
        "You go left.",
      ],
    },
  ],
} as const;

/** Texts for a lost run.  They fit any area. */
export const defeats = {
  /** These give nothing away. */
  plain: [
    "Your machine kneels in the dust, and its lights go out.  After a while, something small arrives and begins to sort your bolts by size.",
    "Your machine falls forward and does not get up.  The winner looks at it for a moment, and then goes back to work.",
    "The cockpit goes dark, one light at a time.  The last one to go out is the one that says everything is fine.",
    "The legs stop first, then the arms, and then the lights.  Somewhere nearby, a printer starts to fill in a form.",
    "Everything stops at once.  In the quiet, you can hear somebody coming with a broom.",
    "The last thing on your display is a ticket.  Obstruction: cleared.  Priority: low.",
  ],
  /** These hint that the player is being helped, or that this is a test. */
  spoiler: [
    "The last thing on your display is a ticket.  Visitor: lost.  Mold: retained.  Begin again.",
    "Somebody carries what is left of you back to the Scrapfields, and buries it up to the shoulders, where the next one will find it.",
    "As you fall, the winner takes one step back, and waits.  It seems to hope that you will get up.",
    "The machine that beat you stays until your lights go out.  Then it writes something down, and underlines it twice.",
    "A line of text crosses your display before it goes dark.  EVADES LATE.  RUNS HOT.  PROMISING.",
    "Far away, a mold opens, still warm.  The next machine will have a dent in its left shoulder, to match yours.",
  ],
} as const;

/** Picks a text for a run that was lost in this area. */
export function defeatFor(area: number, random: Random): string {
  const texts = mayHintAtHelp(area)
    ? [...defeats.plain, ...defeats.spoiler]
    : defeats.plain;
  return texts[Math.floor(random() * texts.length)] ?? defeats.plain[0];
}
