/**
 * The pointer and the pet. The shell says where the pointer is, wherever it
 * is; the page itself only hears of buttons, and only while it has asked for
 * the mouse. It asks while the pointer is on something of the pet's, so every
 * other click goes where it always went.
 */
import type { LoopPetBridge } from "../../loop/transport/desktopBridge";
import type { PetLife, Touched } from "./life";
import { spotAt } from "./room";

type At = readonly [x: number, y: number];

export interface TouchDeps {
  readonly life: () => PetLife | null;
  readonly shell: Pick<LoopPetBridge, "catchMouse">;
  /** Whether a point is on what the pet says. */
  readonly isOnBubble: (at: At) => boolean;
  /** The pet, or what it says, was clicked. */
  readonly onClick: () => void;
}

/** A press that has moved less than this many points is a click, not a grab. */
const GRAB_AFTER = 4;
/** Which paws a button moves: left, right, middle. */
const BUTTON_PAWS: readonly (readonly number[])[] = [[0], [1], [0, 1]];
/** This many points of wheel turn a rolled-up pet by one. */
const WHEEL_POINTS = 30;
const FASTEST_WHEEL = 2;

export class Touch {
  readonly #deps: TouchDeps;
  #at: At = [-1, -1];
  #over: Touched | "bubble" | null = null;
  #press: { readonly what: Touched | "bubble"; readonly from: At; isHolding: boolean } | null = null;
  #hasMouse = false;

  constructor(deps: TouchDeps) {
    this.#deps = deps;
  }

  get isOverPet(): boolean {
    return this.#over === "pet" || this.#over === "bubble";
  }

  #follows(life: PetLife): boolean {
    return life.world.depth > 0;
  }

  /** Says once more where the pointer is, to a pet that only now cares. */
  moveAgain(): void {
    this.move(this.#at);
  }

  /** The pointer moved, or the pet did under it. */
  move(at: At): void {
    const life = this.#deps.life();
    if (!life) return;
    const [x, y] = at;
    const far = Math.hypot(x - this.#at[0], y - this.#at[1]);
    this.#at = at;
    this.look();
    const spot = spotAt(life.view, x, y);
    if (this.#follows(life)) life.tell({ kind: "point", x: spot.x, z: spot.z });
    else if (this.#press) this.#drag(life, spot);
    else if (this.#over === "pet") life.tell({ kind: "stroke", far: far / life.view.scale });
  }

  #drag(life: PetLife, { x, y }: { readonly x: number; readonly y: number }): void {
    const press = this.#press;
    if (!press || press.what === "bubble") return;
    if (press.isHolding) return life.tell({ kind: "move", x, y });
    if (Math.hypot(this.#at[0] - press.from[0], this.#at[1] - press.from[1]) < GRAB_AFTER) return;
    press.isHolding = true;
    life.tell({ kind: "grab", what: press.what, x, y });
  }

  /** Finds what the pointer is on, and has the mouse sent here or past us. */
  look(): void {
    const life = this.#deps.life();
    this.#over = life ? this.#overIn(life) : null;
    const wantsMouse = this.#over !== null || this.#press !== null;
    document.documentElement.style.cursor = this.#press?.isHolding ? "grabbing" : this.#over === "bubble" ? "pointer" : this.#over ? "grab" : "";
    if (wantsMouse === this.#hasMouse) return;
    this.#hasMouse = wantsMouse;
    void this.#deps.shell.catchMouse(wantsMouse);
  }

  #overIn(life: PetLife): Touched | "bubble" | null {
    if (this.#deps.isOnBubble(this.#at)) return "bubble";
    const touched = life.touchedAt(...this.#at);
    // A pet that follows the pointer is always under it. Clicks have to go through it.
    return this.#follows(life) && touched === "pet" ? null : touched;
  }

  down(): void {
    const life = this.#deps.life();
    this.look();
    if (!life || !this.#over) return;
    this.#press = { what: this.#over, from: this.#at, isHolding: false };
    if (this.#follows(life) && this.#over === "wool") life.tell({ kind: "pull", isOn: true });
  }

  up(): void {
    const press = this.#press;
    const life = this.#deps.life();
    this.#press = null;
    if (press && life) {
      if (this.#follows(life) && press.what === "wool") life.tell({ kind: "pull", isOn: false });
      else if (press.isHolding) life.tell({ kind: "drop" });
      else if (press.what !== "wool") this.#deps.onClick();
    }
    this.look();
  }

  /** A click anywhere on the screen: a pet that follows the pointer pats the place. */
  tap(button: number): void {
    const life = this.#deps.life();
    const legs = BUTTON_PAWS[button];
    if (life && legs && this.#follows(life) && !this.#over && !this.#press) life.tell({ kind: "tap", legs });
  }

  wheel(by: number): void {
    const life = this.#deps.life();
    if (life && this.#follows(life)) life.tell({ kind: "wheel", by: Math.max(-FASTEST_WHEEL, Math.min(FASTEST_WHEEL, by / WHEEL_POINTS)) });
  }
}
