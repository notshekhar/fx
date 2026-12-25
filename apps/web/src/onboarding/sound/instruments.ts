/** The few sounds the score is made of, all synthesised: no audio files, no licences. */

/** Where a sound goes and when it starts, in the audio clock's seconds. */
export interface Voice {
  readonly audio: AudioContext;
  readonly out: AudioNode;
  readonly at: number;
}

const NOISE_SECONDS = 3;
const noiseByContext = new WeakMap<AudioContext, AudioBuffer>();

export function noiseSource(audio: AudioContext): AudioBufferSourceNode {
  let buffer = noiseByContext.get(audio);
  if (!buffer) {
    buffer = audio.createBuffer(1, audio.sampleRate * NOISE_SECONDS, audio.sampleRate);
    fillWithNoise(buffer.getChannelData(0));
    noiseByContext.set(audio, buffer);
  }
  const source = audio.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  return source;
}

function fillWithNoise(samples: Float32Array, fade: (part: number) => number = () => 1): void {
  for (let index = 0; index < samples.length; index++) {
    samples[index] = (Math.random() * 2 - 1) * fade(index / samples.length);
  }
}

export function filter(audio: AudioContext, type: BiquadFilterType, frequency: number, q = 0.7): BiquadFilterNode {
  const node = audio.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.Q.value = q;
  return node;
}

/** Silent, up to `level` over `attack`, back to silence at `length`. */
export function swell({ audio, at }: Voice, level: number, attack: number, length: number): GainNode {
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(level, at + attack);
  gain.gain.setTargetAtTime(0, at + Math.max(attack, length * 0.55), length * 0.16);
  return gain;
}

/** A large, soft room, so nothing sounds like it comes from a chip. */
export function createRoom(audio: AudioContext): ConvolverNode {
  const seconds = 3.6;
  const impulse = audio.createBuffer(2, audio.sampleRate * seconds, audio.sampleRate);
  for (const channel of [0, 1]) fillWithNoise(impulse.getChannelData(channel), (part) => (1 - part) ** 3.2);
  const room = audio.createConvolver();
  room.buffer = impulse;
  return room;
}

/** Bristles on paper, moving around the stroke from right to left. */
export function brush(voice: Voice, length: number): void {
  const { audio, out, at } = voice;
  const source = noiseSource(audio);
  const band = filter(audio, "bandpass", 700, 0.9);
  band.frequency.setValueAtTime(700, at);
  band.frequency.linearRampToValueAtTime(2300, at + length * 0.45);
  band.frequency.linearRampToValueAtTime(3600, at + length);
  const grain = audio.createGain();
  grain.gain.value = 0.7;
  const flutter = audio.createOscillator();
  flutter.frequency.value = 17;
  const depth = audio.createGain();
  depth.gain.value = 0.3;
  flutter.connect(depth).connect(grain.gain);
  const pan = audio.createStereoPanner();
  pan.pan.setValueAtTime(0.1, at);
  pan.pan.linearRampToValueAtTime(0.6, at + length * 0.3);
  pan.pan.linearRampToValueAtTime(-0.6, at + length * 0.8);
  source.connect(band).connect(grain).connect(swell(voice, 0.2, length * 0.18, length)).connect(pan).connect(out);
  for (const node of [source, flutter]) {
    node.start(at);
    node.stop(at + length * 1.7);
  }
}

/** A slow, wide chord: two slightly detuned saws per note behind a closing filter. */
export function pad(voice: Voice, notes: readonly number[], length: number, level = 0.05, attack = 1.6): void {
  const { audio, out, at } = voice;
  const tone = filter(audio, "lowpass", 300);
  tone.frequency.setValueAtTime(300, at);
  tone.frequency.linearRampToValueAtTime(1150, at + attack * 1.4);
  tone.frequency.linearRampToValueAtTime(380, at + length);
  tone.connect(swell(voice, level, attack, length)).connect(out);
  for (const note of notes) {
    for (const detune of [-7, 6]) {
      const oscillator = audio.createOscillator();
      oscillator.type = "sawtooth";
      oscillator.frequency.value = note;
      oscillator.detune.value = detune;
      oscillator.connect(tone);
      oscillator.start(at);
      oscillator.stop(at + length * 1.7);
    }
  }
}

const BELL_PARTIALS = [[1, 1], [2.76, 0.32], [5.4, 0.1]] as const;

export function bell(voice: Voice, note: number, level = 0.07): void {
  const { audio, out, at } = voice;
  const pan = audio.createStereoPanner();
  pan.pan.value = Math.random() * 1.2 - 0.6;
  pan.connect(out);
  for (const [ratio, share] of BELL_PARTIALS) {
    const ring = 2.4 / ratio;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level * share, at + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + ring);
    const oscillator = audio.createOscillator();
    oscillator.frequency.value = note * ratio;
    oscillator.connect(gain).connect(pan);
    oscillator.start(at);
    oscillator.stop(at + ring);
  }
}

export function wind(voice: Voice, length: number, level = 0.09): void {
  const { audio, out, at } = voice;
  const source = noiseSource(audio);
  const air = filter(audio, "bandpass", 420, 0.6);
  const gust = audio.createOscillator();
  gust.frequency.value = 0.23;
  const reach = audio.createGain();
  reach.gain.value = 190;
  gust.connect(reach).connect(air.frequency);
  source.connect(air).connect(swell(voice, level, 1.2, length)).connect(out);
  for (const node of [source, gust]) {
    node.start(at);
    node.stop(at + length * 1.7);
  }
}

/** Stone on stone, then a small fire that hisses and goes out. */
export function strike(voice: Voice): void {
  const { audio, out, at } = voice;
  for (const [delay, level] of [[0, 0.5], [0.07, 0.3]] as const) {
    const click = noiseSource(audio);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(level, at + delay);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + delay + 0.07);
    click.connect(filter(audio, "highpass", 2600)).connect(gain).connect(out);
    click.start(at + delay, delay);
    click.stop(at + delay + 0.1);
  }
  const fizz = noiseSource(audio);
  const band = filter(audio, "bandpass", 3200, 0.8);
  band.frequency.setValueAtTime(3200, at);
  band.frequency.exponentialRampToValueAtTime(500, at + 2.2);
  fizz.connect(band).connect(swell(voice, 0.11, 0.2, 2.2)).connect(out);
  fizz.start(at);
  fizz.stop(at + 3.2);
}

/** Fire that has caught: a low roar opening out. */
export function whoosh(voice: Voice): void {
  const { audio, out, at } = voice;
  const source = noiseSource(audio);
  const body = filter(audio, "lowpass", 200);
  body.frequency.setValueAtTime(200, at);
  body.frequency.exponentialRampToValueAtTime(3800, at + 0.35);
  body.frequency.exponentialRampToValueAtTime(160, at + 2.6);
  source.connect(body).connect(swell(voice, 0.4, 0.12, 2.4)).connect(out);
  source.start(at);
  source.stop(at + 4);
}
