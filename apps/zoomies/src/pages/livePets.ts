/** The chosen animals, alive on a shelf of the settings page: the same simulation as on the screen, in a small room. */
import { type LifeOptions, POINTS_PER_CM, Pacing, type PetKind, PetLife, type PetRoom, type PetSize, Stage, sizeOf, tallnessOf } from "pet-engine";
import { kindsOf } from "pet-engine/desktop/choosing";
import type { PetSettings } from "pet-engine/desktop/protocol";

/** So much of the shelf a cat takes, and so much of the shelf stays free over the tallest of them, in cm and in points. */
const ROOM_EACH = 42;
const OVER_THEM = 14;

/** Large enough to see their faces, whatever size they are on the screen, and small enough for all of them to fit. */
function sizeFor(kinds: readonly PetKind[], { width, height }: PetRoom): PetSize {
  const wide = ROOM_EACH * kinds.reduce((sum, kind) => sum + sizeOf(kind), 0);
  const tall = Math.max(...kinds.map(tallnessOf));
  const fits = (size: PetSize): boolean => wide * POINTS_PER_CM[size] <= width && tall * POINTS_PER_CM[size] + OVER_THEM <= height;
  return (["large", "medium"] as const).find(fits) ?? "small";
}

/** There is nothing here to follow or to hear, and no cage. */
function inHere(settings: PetSettings, room: PetRoom): LifeOptions {
  const kinds = kindsOf(settings);
  return { kinds, size: sizeFor(kinds, room), follows: false, inCage: false };
}

export class LivePets {
  readonly #stage: Stage;
  readonly #pacing = new Pacing();
  readonly #room: PetRoom;
  #life: PetLife;
  #showsSkeleton: boolean;
  #drawnAt = performance.now();

  constructor(home: HTMLElement, settings: PetSettings) {
    const { clientWidth: width, clientHeight: height } = home;
    this.#room = { width, height, surfaces: [{ id: "screen", from: 0, to: width, top: height }] };
    this.#stage = new Stage(home);
    this.#showsSkeleton = settings.showsSkeleton;
    this.#life = new PetLife(this.#room, inHere(settings, this.#room), Date.now() % 1e6);
    this.#next();
  }

  become(settings: PetSettings): void {
    this.#pacing.hurry();
    this.#showsSkeleton = settings.showsSkeleton;
    this.#life = this.#life.become(inHere(settings, this.#room));
  }

  /** The browser stops asking for frames while nobody sees the window. */
  #next(): void {
    requestAnimationFrame((now) => {
      this.#life.advance(Math.max(0, now - this.#drawnAt) / 1000);
      this.#drawnAt = now;
      this.#stage.draw(this.#life, devicePixelRatio, this.#showsSkeleton, this.#pacing.due(this.#life, now));
      this.#next();
    });
  }
}
