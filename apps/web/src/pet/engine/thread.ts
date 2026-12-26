/** The thread that comes off the ball: a chain of points that flies, falls, and lies where it was laid. */
import { bodyOf } from "./animals";
import type { Pet, Wool } from "./pet";
import { GRAVITY, LEG, STEP } from "./skeleton";
import { type Surface, lowestOf, surfaceUnder } from "./surfaces";
import { type Vec, add, between, minus, mix, size, unit } from "./vectors";

/** The thread is a chain of points this far apart. Rolling away unwinds it, rolling back over it winds it in. */
export const THREAD_LINK = 1.6;

export const LOOSE_LINKS = 18;

const MOST_LINKS = 58;

/** Less wool on the ball, smaller ball. */
export const woolSize = (wool: Pick<Wool, "thread">): number => mix(5.8, 4.5, (wool.thread.length - LOOSE_LINKS) / (MOST_LINKS - LOOSE_LINKS));

export const THREAD_LIES = 0.35;

/** The thread leaves the ball on the side where it lies. */
export function threadStart({ x, y, z, out, thread }: Wool, floor: number): Vec {
  const start = add([x, y, z], unit(out), woolSize({ thread }) * 0.92);
  start[1] = Math.max(start[1], floor + THREAD_LIES);
  return start;
}

/** Rolling pays the thread out and lays it down. In the air it only comes off the ball when it is pulled tight. */
export function unwind(wool: Wool, floor: number): void {
  const { thread, threadBefore } = wool;
  const middle: Vec = [wool.x, wool.y, wool.z];
  wool.out = unit(between(unit(wool.out), unit(minus(thread[2]!, middle)), 14 * STEP));
  const isOnFloor = wool.y < floor + woolSize(wool) + 0.1;
  const start = threadStart(wool, floor);
  while (thread.length < MOST_LINKS && size(minus(start, thread[0]!)) > THREAD_LINK * (isOnFloor ? 1.05 : 1.7)) {
    const way = unit(minus(start, thread[0]!));
    // Wool that was wound up does not lie straight: it is laid down loosely, in waves.
    const link = isOnFloor ? add(add(thread[0]!, way, THREAD_LINK * 0.8), [-way[2], 0, way[0]], Math.sin(thread.length * 0.7) * THREAD_LINK * 0.55) : add(thread[0]!, way, THREAD_LINK);
    thread.unshift(link);
    threadBefore.unshift([...link]);
  }
  const isUnderBall = ([x, , z]: Vec): boolean => Math.hypot(x - wool.x, z - wool.z) < woolSize(wool) * 0.8;
  const isRollingBack = (thread[3]![0] - wool.x) * wool.vx + (thread[3]![2] - wool.z) * wool.vz > 0;
  while (isOnFloor && isRollingBack && thread.length > LOOSE_LINKS && isUnderBall(thread[1]!)) {
    thread.shift();
    threadBefore.shift();
  }
}

/** The thread flies and falls, cannot stretch, does not like sharp bends, and stays where it lies until it is pulled. */
const THREAD_PASSES = 7;

export function moveThread(pet: Pet, floor: number, surfaces: readonly Surface[]): void {
  const { wool } = pet;
  const { thread, threadBefore } = wool;
  const start = threadStart(wool, floor);
  // The ball may lie on an edge that the thread hangs over: every point has its own floor.
  const floors = thread.map((point) => floorUnder(surfaces, point));
  thread.forEach((point, i) => fly(point, threadBefore, i));
  pushThread(pet, floors);
  for (let pass = 0; pass < THREAD_PASSES; pass++) {
    // From the ball to the end and back, so that a pull reaches the whole thread in one step.
    for (let i = 0; i < thread.length; i++) holdLink(thread, start, i);
    for (let i = thread.length - 1; i >= 0; i--) holdLink(thread, start, i);
    for (let i = 2; i < thread.length; i++) keepApart(thread[i - 2]!, thread[i]!, THREAD_LINK * 1.45);
    keepOutOfBall(wool);
    thread.forEach((point, i) => { point[1] = Math.max(point[1], floors[i]! + THREAD_LIES); });
  }
  thread.forEach((point, i) => rubOnFloor(point, threadBefore[i]!, floors[i]!));
  const isStill = thread.every((point, i) => farApart(point, threadBefore[i]!) < 1e-3);
  wool.still = isStill ? wool.still + STEP : 0;
}

/** Points come up through a surface from below, and lie on it once they are over it. */
const floorUnder = (surfaces: readonly Surface[], [x, y]: Vec): number => surfaceUnder(surfaces, x, y + 5)?.y ?? lowestOf(surfaces);

/** It goes on as it was going, and falls. */
function fly(point: Vec, threadBefore: Vec[], i: number): void {
  const [x, y, z] = threadBefore[i]!;
  threadBefore[i] = [...point];
  point[0] += (point[0] - x) * 0.994;
  point[1] += (point[1] - y) * 0.994 - GRAVITY * STEP ** 2;
  point[2] += (point[2] - z) * 0.994;
}

/** Moves two points along the line between them: `off` is how much too long it is, `share` what the first one takes. */
function pullTogether(a: Vec, b: Vec, off: number, share: number): void {
  const line = minus(b, a);
  for (const axis of [0, 1, 2] as const) {
    a[axis] += line[axis] * off * share;
    b[axis] -= line[axis] * off * (1 - share);
  }
}

const farApart = (a: Vec, b: Vec): number => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1e-6;

function holdLink(thread: Vec[], start: Vec, i: number): void {
  // The ball itself is not moved by its thread.
  const a: Vec = i ? thread[i - 1]! : [...start];
  const b = thread[i]!;
  const far = farApart(a, b);
  if (far > THREAD_LINK) pullTogether(a, b, (far - THREAD_LINK) / far, i ? 0.5 : 0);
}

function keepApart(a: Vec, b: Vec, least: number): void {
  const far = farApart(a, b);
  if (far < least) pullTogether(a, b, ((far - least) / far) * 0.25, 0.5);
}

function keepOutOfBall(wool: Wool): void {
  const middle: Vec = [wool.x, wool.y, wool.z];
  // A little less than the ball itself: it rolls over a thread that lies flat.
  const radius = woolSize(wool) - 0.5;
  for (const point of wool.thread) {
    const far = farApart(middle, point);
    if (far < radius) pullTogether(middle, point, (far - radius) / far, 0);
  }
}

/** Paws on the floor push the thread aside. */
function pushThread(pet: Pet, floors: readonly number[]): void {
  const { paw: wide } = bodyOf(pet);
  for (const { first } of LEG) {
    const paw = pet.joints[first + 3]!;
    pet.wool.thread.forEach((point, i) => {
      if (Math.max(paw[1] - 1, point[1]) > floors[i]! + wide || Math.abs(paw[1] - point[1]) > wide + 1) return;
      const [dx, dz] = [point[0] - paw[0], point[2] - paw[2]];
      const far = Math.hypot(dx, dz) || 1;
      if (far > wide) return;
      point[0] += (dx / far) * (wide - far) * 0.2;
      point[2] += (dz / far) * (wide - far) * 0.2;
    });
  }
}

/** Less than this in a step does not move a thread that lies on the floor. */
const THREAD_STICKS = 0.012;

function rubOnFloor(point: Vec, before: Vec, floor: number): void {
  if (point[1] > floor + THREAD_LIES + 0.02) return;
  before[1] = point[1];
  const [dx, dz] = [point[0] - before[0], point[2] - before[2]];
  const far = Math.hypot(dx, dz) || 1;
  const kept = Math.max(0, far - THREAD_STICKS) / far;
  point[0] = before[0] + dx * kept;
  point[2] = before[2] + dz * kept;
}
