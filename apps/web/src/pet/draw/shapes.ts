/**
 * The body as shapes to paint. Every bone is a cone with round ends. Seen from far away, the outline of such a cone is
 * exactly two circles and their tangents, so the outline of a whole pet can be worked out per pixel, and is right from every side.
 */
import { type Coat, bodyOf } from "../engine/animals";
import type { Body } from "../engine/bodies";
import { sideOf } from "../engine/frame";
import { headFrame } from "../engine/headFrame";
import type { Pet } from "../engine/pet";
import { CHEST, EAR_A, EAR_B, HEAD, HIP, LEG, MIDDLE, NECK, STEP, TAIL, TAIL_BONES, TIP_A, TIP_B } from "../engine/skeleton";
import { type Vec, add, clamp, during, minus, unit } from "../engine/vectors";
import { type Camera, facingUs } from "./camera";

export interface Shape {
  readonly from: Vec;
  readonly to: Vec;
  readonly wide: number;
  readonly narrow: number;
  /** How softly it flows into the shape before it. */
  readonly blend: number;
  /** -1 is the coat's light ink, 1 its dark one. */
  readonly tone: number;
  /** How clearly its edge shows where it covers something else. */
  readonly crease: number;
  /** Only darkens. */
  readonly shade: number;
}

/** Shapes that belong together. Groups cover each other by how near they are. */
export interface Group {
  readonly name: string;
  readonly at: Vec;
  readonly shapes: readonly Shape[];
}

const shape = (from: Vec, to: Vec, wide: number, narrow: number, look: Partial<Pick<Shape, "blend" | "tone" | "crease" | "shade">> = {}): Shape => ({ from, to, wide, narrow, blend: 1, tone: 0, crease: 0, shade: 0, ...look });

export function shapesOf(pet: Pet, coat: Coat, camera: Camera): Group[] {
  const { joints } = pet;
  const body = bodyOf(pet);
  return [
    { name: "tail", at: joints[TAIL + 5]!, shapes: tailShapes(pet, body, coat) },
    { name: "body", at: joints[MIDDLE]!, shapes: bodyShapes(pet, body) },
    headGroup(pet, body, coat),
    ...legShapes(pet, body, coat, camera).map((shapes, i) => ({ name: `leg${i}`, at: joints[LEG[i]!.first + 3]!, shapes })),
  ];
}

function tailShapes({ joints, fluff }: Pet, { tail }: Body, coat: Coat): Shape[] {
  // Half as thick again when it has had a fright, if there is enough fur on it.
  const thick = 1 + (fluff.at - 1) * tail.fluffs;
  return Array.from({ length: TAIL_BONES - 1 }, (_, i) =>
    shape(joints[TAIL + i]!, joints[TAIL + i + 1]!, tail.sizes[i]! * thick, tail.sizes[i + 1]! * thick, { blend: 0.04, tone: coat.tail?.(i) ?? 0, crease: tail.curls ? 0.9 : 0 }));
}

/** A soft body: rounder when it is pressed down on its legs, longer and thinner when it flies. */
const plumpOf = (pet: Pet, part: Pet["hip"], rest: number): number =>
  1 + clamp((rest + pet.floor - part.y) * 0.035, -0.08, 0.16) * (pet.inAir ? 0.5 : 1) - Math.min(0.08, Math.abs(part.vy) / 3500);

function bodyShapes(pet: Pet, { girth, ruff }: Body): Shape[] {
  const { joints, pose } = pet;
  const breath = Math.sin(pet.step * STEP * 2.4) * 0.14;
  const hips = 4.3 * girth * plumpOf(pet, pet.hip, pose.hip.at);
  const belly = 4.3 * girth + breath;
  const chest = 4.2 * girth * plumpOf(pet, pet.chest, pose.chest.at);
  return [
    shape(joints[HIP]!, joints[MIDDLE]!, hips, belly),
    shape(joints[MIDDLE]!, joints[CHEST]!, belly, chest, { blend: 1.4 }),
    shape(joints[CHEST]!, joints[NECK]!, chest, 3.7 * ruff, { blend: 1.4 }),
  ];
}

function headGroup(pet: Pet, { skull, snout, ear, cheeks }: Body, coat: Coat): Group {
  const { joints } = pet;
  const head = joints[HEAD]!;
  const { up, side, ahead } = headFrame(pet);
  const cheek = (way: number): Vec => add(add(head, side, way * 1.3 * cheeks), up, -0.3 * cheeks);
  const spot = ([out, high]: readonly [number, number]): Vec => add(add(head, ahead, out), up, high);
  const oneEar = (base: number, tip: number, tone: number): Shape => shape(joints[base]!, joints[tip]!, ear.wide, ear.narrow, { blend: ear.blend, tone, crease: 1 });
  const { ears = 0 } = coat;
  const [left, right] = typeof ears === "number" ? [ears, ears] : ears;
  return {
    name: "head",
    at: add(head, ahead, 2),
    shapes: [
      shape(cheek(-1), cheek(1), skull, skull, { crease: 1 }),
      shape(spot(snout.from), spot(snout.to), snout.wide, snout.narrow, { blend: 2, tone: coat.snout ?? 0, crease: 1 }),
      oneEar(EAR_A, TIP_A, left),
      oneEar(EAR_B, TIP_B, right),
    ],
  };
}

function legShapes(pet: Pet, { thickLegs: thick, paw: wide }: Body, coat: Coat, camera: Camera): Shape[][] {
  // The two legs on the far side are a little in the body's shade, so that four legs can be told apart.
  const sideways = facingUs(camera, sideOf(pet));
  return LEG.map(({ front, side, first }) => {
    const shade = during(-side * sideways, 0.35, 0.8);
    const [top, knee, ankle, paw] = pet.joints.slice(first, first + 4) as [Vec, Vec, Vec, Vec];
    const toes = add(paw, unit(minus(paw, ankle)), 0.7);
    const tone = coat.legs ?? 0;
    const middle = (front ? 2.35 : 2.6) * thick;
    // Thick where it leaves the body and thinner all the way down: the leg grows out of the belly.
    return [
      shape(top, knee, (front ? 3 : 3.7) * thick, middle, { shade }),
      shape(knee, ankle, middle, wide, { blend: 1.2, tone, shade, crease: 0.1 }),
      shape(ankle, toes, wide * 0.97, wide * 0.97, { blend: 1.3, tone: coat.paws ?? tone, shade, crease: 0.9 }),
    ];
  });
}
