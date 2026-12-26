/** The skeleton as it is simulated, drawn over the pet: for whoever works on it. */
import type { Pet } from "../engine/pet";
import { BONES, HEAD, LEGS, TIP_B } from "../engine/skeleton";
import { type Camera, look } from "./camera";
import { disc } from "./trace";

/** By the higher joint of a bone: spine, ears, tail, front legs, hind legs. */
const BONE_INKS: readonly (readonly [below: number, color: string])[] = [[HEAD + 1, "#f5b942"], [TIP_B + 1, "#5ee08a"], [LEGS, "#b18cff"], [LEGS + 8, "#ff5d7a"], [Infinity, "#4cc3f0"]];

export function drawBones(ink: CanvasRenderingContext2D, { joints }: Pet, camera: Camera): void {
  const at = joints.map((joint) => look(camera, joint));
  ink.lineCap = "round";
  ink.lineWidth = 0.5;
  for (const [a, b] of BONES) {
    ink.strokeStyle = BONE_INKS.find(([below]) => b < below)![1];
    ink.beginPath();
    ink.moveTo(at[a]![0], at[a]![1]);
    ink.lineTo(at[b]![0], at[b]![1]);
    ink.stroke();
  }
  ink.fillStyle = "#fff";
  for (const [x, y] of at) disc(ink, x, y, 0.42);
}
