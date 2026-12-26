/**
 * Starts a packaged Zoomies, with a home of its own, and waits until there is
 * an animal on the screen. A build that cannot show one is not released.
 *
 *     bun smoke.ts <the program> [seconds to go on for]
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [program, goesOn = "0"] = process.argv.slice(2);
if (!program) throw new Error("which program?");

const PORT = 47_611;
const GIVES_UP_AFTER = 60_000;
const LOOKS_EVERY = 500;

/** Where on the screen something is painted, if the window is shown and a pet is in it. */
const PLACE_OF_PET = `(() => {
  const isPainted = ({ width, height }, ink) => width > 0 && ink.getImageData(0, 0, width, height).data.some((value) => value > 0);
  const pet = [...document.querySelectorAll("canvas.pet")].find((canvas) => isPainted(canvas, canvas.getContext("2d")));
  if (!pet || document.visibilityState !== "visible") return null;
  const { x, y, width, height } = pet.getBoundingClientRect();
  return [screenX + x, screenY + y, width, height].map(Math.round).join(" ");
})()`;

interface Page {
  readonly url: string;
  readonly webSocketDebuggerUrl: string;
}

async function evaluate({ webSocketDebuggerUrl }: Page, expression: string): Promise<unknown> {
  const socket = new WebSocket(webSocketDebuggerUrl);
  try {
    await new Promise((resolve, reject) => Object.assign(socket, { onopen: resolve, onerror: reject }));
    const answer = new Promise<string>((resolve) => (socket.onmessage = ({ data }) => resolve(String(data))));
    socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, returnByValue: true } }));
    return JSON.parse(await answer).result?.result?.value;
  } finally {
    socket.close();
  }
}

/** Null for as long as the app is still starting. */
async function placeOfPet(): Promise<string | null> {
  try {
    const pages = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()) as Page[];
    const page = pages.find(({ url }) => url.endsWith("pet.html"));
    return page ? ((await evaluate(page, PLACE_OF_PET)) as string | null) : null;
  } catch {
    return null;
  }
}

async function waitForPet(): Promise<string | null> {
  for (const end = Date.now() + GIVES_UP_AFTER; Date.now() < end; await Bun.sleep(LOOKS_EVERY)) {
    const place = await placeOfPet();
    if (place) return place;
  }
  return null;
}

const home = await mkdtemp(join(tmpdir(), "zoomies-smoke-"));
const app = Bun.spawn([program, `--remote-debugging-port=${PORT}`], { env: { ...process.env, ZOOMIES_HOME: home }, stdout: "inherit", stderr: "inherit" });
const place = await waitForPet();
console.log(place ? `✓ there is an animal on the screen, at ${place}` : "✗ no animal came");
if (place) await Bun.sleep(Number(goesOn) * 1000);
const isStillThere = app.exitCode === null;
if (!isStillThere) console.log(`✗ the app went away by itself (${app.exitCode})`);
app.kill();
await app.exited;
// Windows lets go of an app's files a moment after it is gone.
await rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
process.exit(place && isStillThere ? 0 : 1);
