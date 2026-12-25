/** The sounds a hand makes: glass, felt and air rather than clicks. */
import { filter, noiseSource, type Voice } from "./instruments";

/** Quieter to one side, following where on screen the touch was: -1 left, 1 right. */
function placed({ audio, out }: Voice, side: number): AudioNode {
  const pan = audio.createStereoPanner();
  pan.pan.value = Math.max(-1, Math.min(1, side)) * 0.55;
  pan.connect(out);
  return pan;
}

/** A drop of water on glass: a note that falls into place, with a breath of felt under it. */
export function drop(voice: Voice, note: number, side = 0, level = 0.16): void {
  const { audio, at } = voice;
  const out = placed(voice, side);
  for (const [ratio, share, ring] of [[1, 1, 0.42], [2.01, 0.34, 0.24], [3.98, 0.1, 0.1]] as const) {
    const tone = audio.createOscillator();
    tone.frequency.setValueAtTime(note * ratio * 1.32, at);
    tone.frequency.exponentialRampToValueAtTime(note * ratio, at + 0.028);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level * share, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + ring);
    tone.connect(gain).connect(out);
    tone.start(at);
    tone.stop(at + ring);
  }
  felt({ ...voice, out }, 420, level * 0.9);
}

/** The body of a press: soft, low, over at once. */
export function felt({ audio, out, at }: Voice, cutoff = 300, level = 0.12): void {
  const source = noiseSource(audio);
  const gain = audio.createGain();
  gain.gain.setValueAtTime(level, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
  source.connect(filter(audio, "lowpass", cutoff)).connect(gain).connect(out);
  source.start(at, Math.random() * 2);
  source.stop(at + 0.06);
}

/** Passing over something that can be touched: barely there, a single bristle. */
export function graze(voice: Voice, side: number): void {
  const { audio, at } = voice;
  const source = noiseSource(audio);
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(0.05, at + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.045);
  source.connect(filter(audio, "bandpass", 4200 + Math.random() * 900, 3)).connect(gain).connect(placed(voice, side));
  source.start(at, Math.random() * 2);
  source.stop(at + 0.06);
}

/** One page sliding past another. `towards` 1 goes right, -1 left. */
export function slide(voice: Voice, towards: 1 | -1, seconds = 0.6): void {
  const { audio, out, at } = voice;
  const source = noiseSource(audio);
  const band = filter(audio, "bandpass", 500, 0.8);
  band.frequency.setValueAtTime(500, at);
  band.frequency.exponentialRampToValueAtTime(2600, at + seconds * 0.4);
  band.frequency.exponentialRampToValueAtTime(420, at + seconds);
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(0.13, at + seconds * 0.35);
  gain.gain.linearRampToValueAtTime(0, at + seconds);
  const pan = audio.createStereoPanner();
  pan.pan.setValueAtTime(-0.7 * towards, at);
  pan.pan.linearRampToValueAtTime(0.7 * towards, at + seconds);
  source.connect(band).connect(gain).connect(pan).connect(out);
  source.start(at, Math.random());
  source.stop(at + seconds);
}

/** A deep, round hit felt more than heard, under the window opening. */
export function thump({ audio, out, at }: Voice, level = 0.5): void {
  const tone = audio.createOscillator();
  tone.frequency.setValueAtTime(110, at);
  tone.frequency.exponentialRampToValueAtTime(36.7, at + 0.35);
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(level, at + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.5);
  tone.connect(gain).connect(out);
  tone.start(at);
  tone.stop(at + 1.5);
}
