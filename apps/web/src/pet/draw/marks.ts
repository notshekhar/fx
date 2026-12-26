/** What is painted on the fur. Each coat lists its marks in the head's and the body's own directions; those you cannot see are left out. */
import { type Coat, DARK, type Mark, bodyOf } from "../engine/animals";
import { sideOf } from "../engine/frame";
import { headFrame } from "../engine/headFrame";
import type { Pet } from "../engine/pet";
import { CHEST, HEAD, HIP, MIDDLE } from "../engine/skeleton";
import { UP, type Vec, add, between, cross, minus, scaled, unit } from "../engine/vectors";
import { type Camera, facingUs } from "./camera";

export interface PlacedMark {
  /** The group of shapes it is painted on. */
  readonly group: "head" | "body";
  readonly from: Vec;
  readonly to: Vec;
  readonly wide: number;
  readonly narrow: number;
  readonly ink: number;
  readonly soft: number;
}

/** Turns a mark's own directions into ones in the room, on the side `way`. */
type Turn = (spot: Vec, way: 1 | -1) => Vec;

export function marksOf(pet: Pet, coat: Coat, camera: Camera): PlacedMark[] {
  return [...(coat.onHead ?? []).flatMap((mark) => headMarks(pet, mark, camera)), ...(coat.onBody ?? []).flatMap((mark) => bodyMarks(pet, mark, camera))];
}

/** The mark on each side it is on, as far as we can see it: where it is from the middle of what it is painted on. */
function seenEnds({ from, to, both, isAlways }: Mark, turn: Turn, camera: Camera): [from: Vec, to: Vec][] {
  return (both ? [1, -1] as const : [1] as const)
    .map((way): [Vec, Vec] => [turn(from, way), turn(to, way)])
    .filter(([a, b]) => isAlways || facingUs(camera, unit(between(a, b, 0.5))) > -0.12);
}

const paintOf = ({ wide, narrow = wide, ink = DARK, soft = 0 }: Mark): Pick<PlacedMark, "wide" | "narrow" | "ink" | "soft"> => ({ wide, narrow, ink, soft });

function headMarks(pet: Pet, mark: Mark, camera: Camera): PlacedMark[] {
  const head = pet.joints[HEAD]!;
  const { up, side, ahead } = headFrame(pet);
  const turn: Turn = ([out, high, across], way) => add(add(scaled(ahead, out), up, high), side, across * way);
  return seenEnds(mark, turn, camera).map(([a, b]) => ({ group: "head", from: add(head, a), to: add(head, b), ...paintOf(mark) }));
}

function bodyMarks(pet: Pet, mark: Mark, camera: Camera): PlacedMark[] {
  const [hips, middle, chest] = [pet.joints[HIP]!, pet.joints[MIDDLE]!, pet.joints[CHEST]!];
  const { girth, spine } = bodyOf(pet);
  const along = unit(minus(chest, hips));
  const side = sideOf(pet);
  const back = unit(cross(cross(along, UP), along));
  const turn: Turn = ([part, high, across], way) => add(add(scaled(along, Math.max(0, part - 1) * spine), back, high * girth), side, across * way * girth);
  const onSpine = (part: number): Vec => (part < 0.5 ? between(hips, middle, part * 2) : between(middle, chest, Math.min(1, part * 2 - 1)));
  return seenEnds(mark, turn, camera).map(([a, b]) => ({ group: "body", from: add(onSpine(mark.from[0]), a), to: add(onSpine(mark.to[0]), b), ...paintOf(mark) }));
}
