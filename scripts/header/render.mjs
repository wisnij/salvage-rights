// Renders the header image of the README from the game's own 3D models.
// Usage: npm run header
//
// Needs Chrome or Chromium.  Set CHROME to its path if it is not found.

import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, preview } from "vite";

const root = fileURLToPath(new URL(".", import.meta.url));
const output = fileURLToPath(new URL("../../docs/header.jpg", import.meta.url));
const timeoutSeconds = 60;
const browsers = process.env.CHROME
  ? [process.env.CHROME]
  : ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable"];

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Starts the first browser that is installed. */
async function openBrowser(url, profile) {
  const options = [
    "--headless=new",
    "--mute-audio",
    // Draw without a graphics card, so that every computer gives the same image.
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--no-first-run",
    `--user-data-dir=${profile}`,
    url,
  ];
  for (const name of browsers) {
    const browser = spawn(name, options, { stdio: "ignore" });
    const started = await new Promise((resolve) => {
      browser.once("spawn", () => resolve(true));
      browser.once("error", () => resolve(false));
    });
    if (started) {
      return browser;
    }
  }
  throw new Error(`Could not start a browser.  Tried: ${browsers.join(", ")}`);
}

const temporary = await mkdtemp(join(tmpdir(), "salvage-rights-header-"));
let server;
let browser;
let timer;
try {
  const site = join(temporary, "site");
  const shared = { root, configFile: false, logLevel: "error" };
  await build({ ...shared, build: { outDir: site, chunkSizeWarningLimit: 2000 } });

  const received = Promise.withResolvers();
  const receiver = {
    name: "receive-image",
    configurePreviewServer({ middlewares }) {
      middlewares.use("/image", async (request, response) => {
        received.resolve(await readBody(request));
        response.end();
      });
      middlewares.use("/error", async (request, response) => {
        received.reject(new Error(String(await readBody(request))));
        response.end();
      });
    },
  };
  server = await preview({
    ...shared,
    plugins: [receiver],
    build: { outDir: site },
    preview: { host: "127.0.0.1", port: 0 },
  });
  const { port } = server.httpServer.address();
  timer = setTimeout(
    () => received.reject(new Error(`No image after ${timeoutSeconds} seconds`)),
    timeoutSeconds * 1000,
  );
  browser = await openBrowser(`http://127.0.0.1:${port}/`, join(temporary, "profile"));

  const image = await received.promise;
  await mkdir(join(output, ".."), { recursive: true });
  await writeFile(output, image);
  console.log(`Wrote ${output} (${Math.round(image.length / 1000)} kB)`);
} finally {
  clearTimeout(timer);
  if (browser !== undefined) {
    const closed = new Promise((resolve) => browser.once("exit", resolve));
    browser.kill();
    await closed;
  }
  await server?.close();
  await rm(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
