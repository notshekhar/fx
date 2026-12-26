/** The head, the eyes that lead it, and what the tail says about the mood. */
import { bodyOf } from "./animals";
import { YOU } from "./expressions";
import { FLICK_LASTS } from "./joints";
import { type Pet, type Want, chance, chase, pickBetween } from "./pet";
import { HEAD, STEP } from "./skeleton";
import { type Vec, clamp, minus } from "./vectors";

export function aimHead(pet: Pet, want: Want): void {
  const head = pet.joints[HEAD]!;
  // With nothing to look at, it looks ahead and a little towards you, so that its face can be seen.
  let [yaw, pitch] = [Math.cos(pet.yaw) * 0.6, 0];
  if (want.look) {
    const { x, y, z, isBeside } = want.look;
    const to: Vec = isBeside ? [x, y - head[1]! + pet.floor, z] : minus([x, y, z], head);
    // The short way round, wherever the body faces.
    yaw = Math.atan2(to[2]!, to[0]!) - pet.yaw;
    yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    pitch = Math.atan2(to[1]!, Math.hypot(to[0]!, to[2]!));
  }
  moveEyes(pet, want, yaw, pitch);
  chase(pet.head.yaw, clamp(yaw, -1.2, 1.2) + (want.shake ?? 0), want.shake ? 40 : 11, 0.85);
  chase(pet.head.pitch, clamp(pitch, -0.55, 0.6) + want.nod, 13, 0.85);
  // It cocks its head at what it is curious about, and rocks it a little with each step.
  chase(pet.head.tilt, (want.tilt ?? 0) + pet.sway.front.at * 0.07, 10, 0.6);
  const time = pet.step * STEP;
  if (time > pet.flick.at + FLICK_LASTS) pet.flick = { ear: Math.floor(chance(pet) * 2), at: time + pickBetween(pet, 1.2, 4.5) };
  if (time > pet.blinkAt + 0.13) pet.blinkAt = time + pickBetween(pet, 1.5, 5);
  chase(pet.eyes, time > pet.blinkAt ? 0 : want.eyes, 38);
  chase(pet.mouth, want.mouth, 30);
  chase(pet.ears, want.ears ?? 0, 14);
  pet.isHappy = want.isHappy ?? false;
  moodOfTail(pet, want);
}

/** Eyes are quicker than the head: they look first, and the head follows. Pupils open wide for anything exciting. */
function moveEyes(pet: Pet, want: Want, yaw: number, pitch: number): void {
  chase(pet.gaze.x, clamp((yaw - pet.head.yaw.at) * 1.5, -1, 1), 34);
  chase(pet.gaze.y, clamp((pitch - pet.head.pitch.at) * 1.5, -1, 1), 34);
  const isThrilled = pet.loose || pet.inAir || want.pose === "crouch" || want.pose === "run" || pet.carry || want.wiggle;
  chase(pet.pupil, isThrilled ? 1 : want.look === YOU ? 0.86 : want.pose === "stand" ? 0.72 : 0.5, 5);
}

/** A tail is still, until its owner gets ready to jump on something, or is a glad dog. */
const wagOf = (pet: Pet, { isHappy, pose, wiggle }: Want): number => (pose === "crouch" || wiggle || (isHappy && bodyOf(pet).tail.wags) ? 1 : 0);

function moodOfTail(pet: Pet, want: Want): void {
  chase(pet.wag, wagOf(pet, want), 6);
  chase(pet.tailSide, Math.cos(pet.yaw) >= 0 ? 1 : -1, 3);
  chase(pet.fluff, 1, 1.6);
}
