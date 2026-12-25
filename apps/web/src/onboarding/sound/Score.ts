/** Everything oren's first launch plays: the music under each scene, and an answer to each touch. */
import { bell, brush, createRoom, pad, strike, whoosh, wind, type Voice } from "./instruments";
import { drop, felt, graze, slide, thump } from "./touches";

const LOUDNESS = 0.6;
const ROOM_SHARE = 0.5;
/** Touches are single short notes; at the music's own level they get lost under it. */
const TOUCH_LOUDNESS = 1.7;
/** Time constant of one scene's music giving way to the next. */
const HANDOVER_SECONDS = 0.7;
const MUTE_SECONDS = 0.06;
/** Moving fast across a list must not turn into a rattle. */
const GRAZE_GAP_SECONDS = 0.05;

/** All in D major pentatonic plus its ninth, so anything can sound over anything. */
const NOTE = {
  D2: 73.42, G2: 98, A2: 110, B2: 123.47, D3: 146.83, "F#3": 185, A3: 220, B3: 246.94, D4: 293.66, E4: 329.63,
  "F#4": 369.99, A4: 440, B4: 493.88, D5: 587.33, E5: 659.25, "F#5": 739.99, A5: 880, B5: 987.77, D6: 1174.66,
} as const;

/** Each touch answers one note higher than the last, so setting up plays a tune. */
const LADDER = [NOTE.D4, NOTE["F#4"], NOTE.A4, NOTE.B4, NOTE.D5, NOTE.E5, NOTE["F#5"], NOTE.A5] as const;

export type Scene = "paint" | "world" | "thinAir" | "night" | "dawn" | "setup" | "gather" | "arrive";
type At = (seconds: number) => Voice;

const chime = (at: At, notes: readonly number[], from: number, gap: number, level: number): void =>
  notes.forEach((note, index) => bell(at(from + index * gap), note, level));

const SCENES: Record<Scene, (at: At) => void> = {
  paint: (at) => {
    brush(at(0), 1.7);
    pad(at(0.2), [NOTE.D2, NOTE.A2], 4, 0.05, 1.6);
  },
  world: (at) => {
    whoosh(at(0));
    thump(at(0.1));
    pad(at(0), [NOTE.D2, NOTE.A2, NOTE["F#3"], NOTE.A3, NOTE.E4], 5, 0.075, 0.6);
    pad(at(1.6), [NOTE.G2, NOTE.D3, NOTE.B3, NOTE["F#4"]], 6, 0.055, 1.2);
    chime(at, [NOTE.D5, NOTE.A5, NOTE.D6], 0.3, 0.13, 0.045);
    chime(at, [NOTE["F#5"], NOTE.D5, NOTE.A5], 1.9, 0.42, 0.045);
  },
  thinAir: (at) => {
    wind(at(0), 6, 0.1);
    pad(at(0), [NOTE.B2, NOTE["F#3"], NOTE.D4], 5.5, 0.045, 1.2);
    strike(at(2.5));
  },
  night: (at) => {
    wind(at(0), 5, 0.035);
    pad(at(0), [NOTE.G2, NOTE.D3, NOTE.A3, NOTE.B3], 6.5, 0.035, 1.8);
    chime(at, [NOTE.A5, NOTE.E5, NOTE.B5, NOTE["F#5"], NOTE.D6, NOTE.A5, NOTE.B5], 0.5, 0.43, 0.026);
  },
  dawn: (at) => {
    whoosh(at(0));
    thump(at(0.2), 0.4);
    pad(at(0), [NOTE.D2, NOTE.A2, NOTE.D3, NOTE["F#3"], NOTE.A3, NOTE.E4, NOTE["F#4"]], 12, 0.085, 1.3);
    chime(at, [NOTE.D5, NOTE["F#5"], NOTE.A5, NOTE.D6], 0.8, 0.16, 0.05);
  },
  setup: (at) => {
    slide(at(0), -1, 0.8);
    pad(at(0.2), [NOTE.D3, NOTE.A3, NOTE.E4], 18, 0.016, 3);
  },
  gather: (at) => {
    // The planet crumbles, its dots rush past, and they ring as they find their places in the "o".
    slide(at(0), -1, 1.2);
    whoosh(at(0.35));
    chime(at, [NOTE.A4, NOTE.D5, NOTE["F#5"], NOTE.A5, NOTE.D5, NOTE["F#5"], NOTE.A5, NOTE.D6], 0.85, 0.11, 0.03);
    pad(at(0), [NOTE.A2, NOTE.E4, NOTE.A3], 5, 0.05, 0.9);
  },
  arrive: (at) => {
    // The "o" bursts; its stars rain down on oren, and the chord is oren coming clear.
    whoosh(at(0.25));
    chime(at, [NOTE.D6, NOTE.A5, NOTE["F#5"], NOTE.D5, NOTE.A4, NOTE["F#4"], NOTE.D4], 0.7, 0.13, 0.05);
    thump(at(1.75), 0.4);
    pad(at(1.2), [NOTE.D2, NOTE.A2, NOTE.D3, NOTE["F#3"], NOTE.A3, NOTE["F#4"]], 3.2, 0.08, 0.3);
  },
};

export class Score {
  readonly #audio = new AudioContext({ latencyHint: "interactive" });
  readonly #master = this.#audio.createGain();
  readonly #room = createRoom(this.#audio);
  readonly #touches: GainNode;
  #scene: GainNode | undefined;
  #rung = 0;
  #grazedAt = 0;

  constructor() {
    const roomShare = this.#audio.createGain();
    roomShare.gain.value = ROOM_SHARE;
    this.#master.gain.value = LOUDNESS;
    this.#room.connect(roomShare).connect(this.#master);
    // Chords, bells and a hand can land together; this keeps their sum from clipping.
    this.#master.connect(this.#audio.createDynamicsCompressor()).connect(this.#audio.destination);
    this.#touches = this.#bus();
    this.#touches.gain.value = TOUCH_LOUDNESS;
  }

  play(scene: Scene): void {
    this.#scene?.gain.setTargetAtTime(0, this.#audio.currentTime, HANDOVER_SECONDS);
    const out = this.#bus();
    this.#scene = out;
    const start = this.#audio.currentTime + 0.02;
    SCENES[scene]((seconds) => ({ audio: this.#audio, out, at: start + seconds }));
  }

  /** The pointer reached something. `side`: -1 at the screen's left edge, 1 at its right. */
  hover(side: number): void {
    if (this.#audio.currentTime - this.#grazedAt < GRAZE_GAP_SECONDS) return;
    this.#grazedAt = this.#audio.currentTime;
    graze(this.#touch(), side);
  }

  press(): void {
    felt(this.#touch());
  }

  choose(side: number): void {
    const note = LADDER[this.#rung % LADDER.length] ?? NOTE.D4;
    this.#rung += 1;
    drop(this.#touch(), note, side);
    drop(this.#touch(0.07), note * 1.5, side, 0.06);
  }

  /** Taking a choice back: the same drop, falling. */
  release(side: number): void {
    this.#rung = Math.max(0, this.#rung - 1);
    drop(this.#touch(), NOTE.A3, side, 0.12);
    drop(this.#touch(0.06), NOTE.D3, side, 0.1);
  }

  turnPage(towards: 1 | -1): void {
    slide(this.#touch(), towards);
    drop(this.#touch(0.1), towards > 0 ? NOTE.A4 : NOTE.D4, 0, 0.1);
  }

  /** The look: morning is high and open, night low and close. */
  look(bright: boolean): void {
    const notes = bright ? [NOTE.A4, NOTE.D5, NOTE["F#5"], NOTE.B5] : [NOTE.D4, NOTE.B3, NOTE["F#3"], NOTE.D3];
    notes.forEach((note, index) => drop(this.#touch(index * 0.045), note, index / 3 - 0.5, 0.09));
  }

  ready(): void {
    chime((seconds) => this.#touch(seconds), [NOTE.A4, NOTE.D5, NOTE["F#5"]], 0, 0.09, 0.07);
  }

  setMuted(muted: boolean): void {
    this.#master.gain.setTargetAtTime(muted ? 0 : LOUDNESS, this.#audio.currentTime, MUTE_SECONDS);
  }

  #touch(delay = 0): Voice {
    return { audio: this.#audio, out: this.#touches, at: this.#audio.currentTime + delay };
  }

  #bus(): GainNode {
    const bus = this.#audio.createGain();
    bus.connect(this.#master);
    bus.connect(this.#room);
    return bus;
  }
}
