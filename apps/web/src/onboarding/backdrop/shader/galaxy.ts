/**
 * The Milky Way, alive: its gas flows, light wanders through it, and we fly through its clouds.
 * Everything is made of one real picture, so it keeps a real sky's detail while never standing still.
 *
 * galaxy.webp is cut from Deep Star Maps 2020 (svs.gsfc.nasa.gov/4851): NASA/Goddard Space
 * Flight Center Scientific Visualization Studio. Gaia DR2: ESA/Gaia/DPAC.
 */
export const GALAXY = `
uniform sampler2D galaxy;
/** Width over height of the galaxy's picture. */
const float GALAXY_SHAPE = 1.6;

/** The picture, mirrored beyond its sides so that it never ends. The haze its far stars leave everywhere is taken off: space is black. */
vec3 galaxyAt(vec2 q) {
  vec2 at_ = 1. - abs(mod(q / vec2(GALAXY_SHAPE, 1.) + .5, 2.) - 1.);
  return max(texture2D(galaxy, at_).rgb - .072, 0.);
}

/** Which way the gas flows. It turns in eddies and never piles up, as it is the slope of a field turned a quarter round. */
vec2 current(vec2 q) {
  vec3 at_ = vec3(q * 2.6, time * .05);
  float here = noise(at_);
  return vec2(noise(at_ + vec3(0., .12, 0.)) - here, here - noise(at_ + vec3(.12, 0., 0.))) / .12;
}

/** The far galaxy, its gas carried along. Two copies take turns: each is let go, and starts again, while the other is seen. */
vec3 flowing(vec2 q) {
  vec2 way = current(q) * .17;
  float one = fract(time * .13), other = fract(one + .5);
  return mix(galaxyAt(q - way * (one - .5)), galaxyAt(q - way * (other - .5)), abs(2. * one - 1.));
}

/** Banks of cloud between us and the galaxy, coming at us one after the other and going by. */
vec3 throughClouds(vec2 q, vec3 behind) {
  for (int layer = 0; layer < 3; layer++) {
    float trip = travelled * .08 + float(layer) / 3.;
    float part = fract(trip), far = 1.05 - .87 * part;
    float own = float(layer) * 7. + floor(trip) * 3.;
    // Each is another stretch of the Milky Way, which lies aslant in the picture.
    vec2 stretch = (hash(vec2(own, 5.)) - .5) * vec2(.8, -.25);
    vec2 at_ = turned(hash(vec2(own, 9.)) * TURN) * (q + camera() * .05 / far) * far + stretch;
    float bank = smoothstep(.40, .66, fbm(vec3(at_ * 3.4, own + time * .03), 3) * 1.15);
    float seen = bank * smoothstep(0., .3, part) * smoothstep(1., .55, part);
    if (seen > .004) behind = mix(behind, galaxyAt(at_) * 1.25, seen * .85);
  }
  return behind;
}

/** Light wandering through the gas: young stars make it blue, hydrogen rose, and old stars leave it amber. */
vec3 wanderingLight(vec2 q) {
  float strong = noise(vec3(q * 1.9 + 4., time * .34));
  float young = noise(vec3(q * 1.5 - 7., time * .2));
  vec3 tint = mix(vec3(1.34, 1.08, .92), vec3(.92, 1.16, 1.72), smoothstep(.3, .7, young));
  tint = mix(tint, vec3(1.42, .94, 1.30), smoothstep(.62, .85, noise(vec3(q * 2.3 + 11., time * .17))) * .7);
  return tint * (.7 + 1.75 * strong * strong + .45 * strong);
}

vec3 milkyWay(vec2 q) {
  // Larger than the screen, by as much as the camera and the current shift it, so that its mirrored sides stay out of sight.
  q /= max(1., size.x / size.y / GALAXY_SHAPE) * 1.3;
  return throughClouds(q, flowing(q + camera() * .03)) * wanderingLight(q);
}
`;
