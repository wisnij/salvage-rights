// The one function of Node.js that compare.ts needs, in place of a dependency on its types.

declare module "node:fs" {
  export function readFileSync(path: string, encoding: "utf8"): string;
}
