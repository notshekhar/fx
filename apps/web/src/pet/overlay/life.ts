/** The pet's life on the desktop: one pet in one room, that goes on when the room or the pet itself is changed. Knows no page. */
import type { PetRoom, PetSettings } from "../../loop/transport/desktopBridge";
import { type View, look } from "../draw/camera";
import { type Crossing, dropFromFloor, stepOntoFloor } from "../engine/crossing";
import { newPet } from "../engine/newPet";
import type { Pet } from "../engine/pet";
import { HEAD, STEP } from "../engine/skeleton";
import { type Input, applyInput, changeWorld, stepPet } from "../engine/step";
import { type Surface, type World, homeIn, surfaceUnder } from "../engine/surfaces";
import { woolSize } from "../engine/thread";
import { type Vec, clamp } from "../engine/vectors";
import { type Place, placeOf, spotAt } from "./room";

/** After a pause, for a slow computer, or one that slept, it goes on from where it was instead of catching up. */
const LONGEST_FRAME = 0.1;
/** The pointer is on something when it is this near, in cm. */
const NEAR_BODY = 6;
const NEAR_LIMB = 3;
/** Its wool lies this far beside it when it comes. */
const WOOL_BESIDE = 32;
/** Room for its body at the ends of what it is put on. */
const FROM_EDGE = 20;

export type Touched = "pet" | "wool";

/** Where it comes: at home, or at the bottom of the screen without one. */
const startIn = (surfaces: readonly Surface[]): Surface | undefined => homeIn(surfaces) ?? surfaces[0];

export class PetLife {
  #room: PetRoom;
  #place: Place;
  #pet: Pet;
  #settings: PetSettings;
  #owed = 0;

  constructor(room: PetRoom, settings: PetSettings, seed: number) {
    this.#room = room;
    this.#settings = settings;
    this.#place = placeOf(room, settings);
    const { surfaces, depth } = this.world;
    const home = startIn(surfaces);
    this.#pet = this.#newPet(home ? (home.from + home.to) / 2 : 0, depth / 2, home?.y ?? 0, seed);
  }

  get pet(): Pet {
    return this.#pet;
  }

  get world(): World {
    return this.#place.world;
  }

  get view(): View {
    return this.#place.view;
  }

  #newPet(x: number, z: number, floor: number, seed: number): Pet {
    const { right } = this.world;
    const wool = x + WOOL_BESIDE < right - FROM_EDGE ? x + WOOL_BESIDE : x - WOOL_BESIDE;
    return newPet({ kind: this.#settings.kind, x, z, floor, seed, wool: { x: wool, z } });
  }

  /** The same life in another room: what moved a little takes the pet along, and what is gone lets it fall. */
  enter(room: PetRoom): PetLife {
    if (room.width !== this.#room.width || room.height !== this.#room.height) return this.#moved(room, this.#settings);
    const next = placeOf(room, this.#settings);
    changeWorld(this.#pet, this.world, next.world);
    this.#place = next;
    this.#room = room;
    return this;
  }

  /** Another animal or another size is a new pet right where the old one was. Another way of living is not. */
  become(settings: PetSettings): PetLife {
    const { kind, size, followsCursor } = this.#settings;
    if (settings.kind !== kind || settings.size !== size) return this.#moved(this.#room, settings);
    this.#settings = settings;
    if (settings.followsCursor !== followsCursor) this.#cross();
    return this;
  }

  /** Between walking on the edges of things and following the pointer. */
  #cross(): void {
    const { world } = this;
    const next = placeOf(this.#room, this.#settings);
    const by = this.#crossingTo(next);
    this.#place = next;
    if (next.world.depth) stepOntoFloor(this.#pet, by, world);
    else dropFromFloor(this.#pet, by, next.world);
  }

  #crossingTo({ world, view }: Place): Crossing {
    const { x, z, floor, wool } = this.#pet;
    const from = ([px, py, pz]: Vec): Vec => {
      const spot = spotAt(view, ...this.onPage([px, py, pz]));
      return world.depth ? [spot.x - px, -py, clamp(spot.z, 0, world.depth) - pz] : [spot.x - px, spot.y - py, -pz];
    };
    // Both are measured where they touch the floor.
    return { pet: from([x, floor, z]), wool: from([wool.x, wool.y - woolSize(wool), wool.z]) };
  }

  #moved(room: PetRoom, settings: PetSettings): PetLife {
    const [x, y] = this.onPage([this.#pet.x, this.#pet.floor, this.#pet.z]);
    const life = new PetLife(room, settings, this.#pet.seed);
    const { world, view } = life;
    const spot = spotAt(view, x, y);
    const at = clamp(spot.x, world.left + FROM_EDGE, world.right - FROM_EDGE);
    if (world.depth) life.#pet = life.#newPet(at, clamp(spot.z, 0, world.depth), 0, this.#pet.seed);
    else life.#pet = life.#newPet(at, 0, surfaceUnder(world.surfaces, at, spot.y + FROM_EDGE)?.y ?? startIn(world.surfaces)?.y ?? 0, this.#pet.seed);
    life.#pet.mood = this.#pet.mood;
    return life;
  }

  tell(input: Input): void {
    applyInput(this.#pet, input, this.world);
  }

  advance(seconds: number): void {
    this.#owed += Math.min(seconds, LONGEST_FRAME);
    for (; this.#owed >= STEP; this.#owed -= STEP) stepPet(this.#pet, this.world);
  }

  /** Where something in the room is on the page. */
  onPage(point: Vec): readonly [x: number, y: number] {
    const { left, floor, scale, camera } = this.view;
    const [x, y] = look(camera, point);
    return [left + (x - camera.x) * scale, floor + y * scale];
  }

  /** What there is to touch at a point of the page. */
  touchedAt(x: number, y: number): Touched | null {
    const { wool, joints } = this.#pet;
    const isNear = (point: Vec, reach: number): boolean => {
      const [px, py] = this.onPage(point);
      return Math.hypot(px - x, py - y) < reach * this.view.scale;
    };
    if (isNear([wool.x, wool.y, wool.z], woolSize(wool) + NEAR_LIMB)) return "wool";
    return joints.some((joint, i) => isNear(joint, i <= HEAD ? NEAR_BODY : NEAR_LIMB)) ? "pet" : null;
  }
}
