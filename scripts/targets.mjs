// Checks how often each simulated player wins on the difficulty for their skill, and
// that players who always do the same thing do not win more often than an average one.
// DESIGN.md explains the targets.  Usage: npm run targets

import { execFile } from "node:child_process";
import { availableParallelism } from "node:os";
import { promisify } from "node:util";

const targets = [
  { skill: "novice", difficulty: "easy", percent: 85 },
  { skill: "average", difficulty: "normal", percent: 75 },
  { skill: "expert", difficulty: "hard", percent: 50 },
];
const average = targets[1];
const plans = ["favorites", "weapons", "frame", "rush"].map((skill) => ({ skill, difficulty: "normal" }));
const margin = 5;
// Fewer runs are not reliable: 400 runs can be wrong by more than the margin.
const sets = 8;
const runsPerSet = 150;

const run = promisify(execFile);
const simulator = new URL("simulate.ts", import.meta.url).pathname;
const jobs = [...targets, ...plans].flatMap((target) => Array.from({ length: sets }, (_, set) => ({ target, set })));
const results = new Map([...targets, ...plans].map((target) => [target, 0]));

async function work() {
  for (let job = jobs.shift(); job !== undefined; job = jobs.shift()) {
    const { target, set } = job;
    const args = [simulator, runsPerSet, target.skill, target.difficulty, "", set].map(String);
    const { stdout } = await run(process.execPath, args);
    const won = /won (\d+)%/.exec(stdout);
    if (won === null) {
      throw new Error(`The simulator did not give a result: ${stdout}`);
    }
    results.set(target, results.get(target) + Number(won[1]) / sets);
  }
}

// Leave a core free for other programs.
await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 1) }, work));

for (const [{ skill, difficulty, percent }, won] of results) {
  const most = results.get(average);
  const isMet = percent === undefined ? won <= most + margin : Math.abs(won - percent) <= margin;
  const target = percent === undefined ? `at most ${most.toFixed(0)}%` : `${percent}%`;
  console.log(
    `${isMet ? "met   " : "MISSED"} ${skill}, ${difficulty}: won ${won.toFixed(0)}%, target ${target}`,
  );
  if (!isMet) {
    process.exitCode = 1;
  }
}
