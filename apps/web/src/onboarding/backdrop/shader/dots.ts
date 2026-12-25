/**
 * How the dots move. They lie on the planet in its own colours; they stream together into the "o", several
 * to each of its dots, and twinkle there; then every dot bursts, and its stars rain down on oren.
 * Places are parts of the window's height from its centre, y up, like everything in the picture.
 */
import { UNIFORMS } from "./uniforms";

export const DOTS_VERTEX = `
${UNIFORMS}
uniform float density;
/** On the planet and in the "o" in planet radii, on oren in parts of the window's height. */
attribute vec2 birth, from, to;
attribute vec3 birthColour, fromColour, toColour;
attribute float fromSize, own;
varying vec3 colour;
varying float light;
const float LETTER_RADIUS = .09;

float random(float n) { return fract(sin(own * 917.3 + n * 57.1) * 43758.5); }
vec2 anyWay(float turn) { return vec2(cos(turn), sin(turn)); }
float glide(float x) { return x < .5 ? 4. * x * x * x : 1. - pow(-2. * x + 2., 3.) / 2.; }
float glideHard(float x) { return x < .5 ? 8. * pow(x, 4.) : 1. - pow(-2. * x + 2., 4.) / 2.; }

/** Off the planet, the side next to the "o" first, in one curved stream. */
vec2 gathering(vec2 letter, float gathered) {
  vec2 planet_ = vec2(x, y) + gaze * .022 + birth * radius;
  vec2 way = letter - planet_, side = vec2(way.y, -way.x);
  float loose = sin(3.14159 * gathered);
  vec2 strayed = anyWay(random(7.) * 6.283) * .052 * random(8.) * random(8.);
  return mix(planet_, letter, gathered) + (side * (.16 + .3 * random(9.) * random(9.)) + strayed) * loose;
}

vec2 flying(vec2 letter, float arrived) {
  vec2 way = to - letter, side = vec2(way.y, -way.x);
  vec2 floating = anyWay(random(2.) * 6.283 + flown * 3.) * (.009 + .078 * random(3.) * random(3.));
  return mix(letter, to, arrived) + side * sin(3.14159 * arrived) * (random(4.) - .35) * .34 + floating * smoothstep(0., .5, flown) * (1. - arrived);
}

void main() {
  float turn = clamp(.5 + birth.x * .19, 0., 1.) * .3 + random(6.) * .22;
  float gathered = glide(clamp((made - turn) / .48, 0., 1.));
  // Each leaves the "o" in its own time; the last ones land together.
  float arrived = glideHard(clamp((flown - random(1.) * .34) / .66, 0., 1.));
  vec2 letter = from * LETTER_RADIUS;
  vec2 at = flown > 0. ? flying(letter, arrived) : gathering(letter, gathered);
  gl_Position = vec4(at * unit / size * 2., 0., 1.);

  // All the dots that are one dot of the "o" twinkle together.
  float twinkle = 1. + .16 * sin(time * 3. + dot(from, vec2(12.9, 78.2)));
  float inLetter = fromSize * mix(twinkle, .6, smoothstep(0., .5, flown));
  gl_PointSize = mix(mix(1.5, inLetter, gathered * gathered), 1.35, arrived) * density + 1.;
  colour = mix(mix(birthColour, fromColour, smoothstep(.35, .95, gathered)), toColour, smoothstep(.55, 1., arrived));
  light = dots * (1. - .55 * sin(3.14159 * arrived) * (.5 + .5 * sin(flown * 40. + own * 90.)));
}
`;

export const DOTS_FRAGMENT = `
precision mediump float;
varying vec3 colour;
varying float light;
void main() {
  float cover = smoothstep(.5, .2, length(gl_PointCoord - .5)) * light;
  gl_FragColor = vec4(colour * cover, cover);
}
`;
