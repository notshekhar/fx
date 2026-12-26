/** All of a pet, on a square canvas that goes where it goes. */
import type { Pet } from "../engine/pet";
import { HEAD, MIDDLE } from "../engine/skeleton";
import { between } from "../engine/vectors";
import { drawPetShadow, drawPuffs, drawStars } from "./around";
import { drawBones } from "./bones";
import { withBox } from "./box";
import { drawBubbles } from "./bubbles";
import { drawButterfly } from "./butterfly";
import { type View, inWorld, look } from "./camera";
import { drawFace } from "./face";
import type { PetPainter } from "./painter";

/** Wide enough, in cm, for a pet stretched out in any direction and for what it says. */
export const PET_SHEET = 100;

/** Where on the page its canvas belongs, in pixels. */
export function petCorner(pet: Pet, { left, floor, scale, camera }: View): { x: number; y: number } {
  const [x, y] = middleOf(pet, camera);
  return { x: left + (x - camera.x - PET_SHEET / 2) * scale, y: floor + (y - PET_SHEET / 2) * scale };
}

const middleOf = (pet: Pet, camera: View["camera"]): readonly [number, number] => {
  const [x, y] = look(camera, between(pet.joints[MIDDLE]!, pet.joints[HEAD]!, 0.4));
  return [x, y];
};

export function drawPet(ink: CanvasRenderingContext2D, pet: Pet, view: View, painter: PetPainter, showsSkeleton: boolean): void {
  const { camera } = view;
  const middle = middleOf(pet, camera);
  painter.paint(pet, camera, { middle, wide: PET_SHEET, pixels: ink.canvas.width });
  inWorld(ink, view, petCorner(pet, view), () => {
    drawPetShadow(ink, pet, camera);
    withBox(ink, pet, camera, () => {
      ink.drawImage(painter.canvas, middle[0] - PET_SHEET / 2, middle[1] - PET_SHEET / 2, PET_SHEET, PET_SHEET);
      drawFace(ink, pet, camera);
      if (showsSkeleton) drawBones(ink, pet, camera);
    });
    drawBubbles(ink, pet, camera);
    drawButterfly(ink, pet, camera);
    drawPuffs(ink, pet, view);
    drawStars(ink, pet, camera);
  });
}
