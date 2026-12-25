/** What makes the sky deep: a camera that is never quite still, and stars near enough to fly past. */
export const DEPTH = `
/**
 * Where we look from. It sways by itself, leans to the pointer, and goes along with the planet's moves.
 * What is near shifts by a lot of it, what is far by a little.
 */
vec2 camera() {
  vec2 sway = vec2(sin(time * .29), sin(time * .23 + 1.)) * .9;
  return sway + gaze * .4 - vec2(x, y) * .3;
}

/** Stars between us and the sky: each comes out of the middle, faster the nearer it is, and fades before it is a lamp. */
vec3 passingStars(vec2 q) {
  vec3 light = vec3(0.);
  for (int layer = 0; layer < 4; layer++) {
    float trip = travelled * .07 + float(layer) * .25;
    float part = fract(trip), far = 1. - .9 * part;
    // Every trip has stars of its own, or the same ones would come round again.
    float own = float(layer) * 37. + floor(trip) * 11.;
    float scale = 15. * far;
    vec2 at_ = (q + camera() * .05 / far) * scale + own;
    vec2 cell = floor(at_);
    float there = hash(cell + own);
    if (there > .3) continue;
    vec2 place = (vec2(hash(cell + 3.7), hash(cell + 9.1)) - .5) * .7;
    float pixels = length(fract(at_) - .5 - place) / scale * size.y;
    float wide = 1.2 + 2. * part * part;
    float point = exp(-pixels * pixels / (wide * wide)) + .1 / (1. + pixels * pixels * .12) * smoothstep(18., 6., pixels);
    vec3 tint = mix(vec3(.72, .84, 1.), vec3(1., .93, .84), step(.2, there));
    light += tint * point * smoothstep(0., .3, part) * smoothstep(1., .75, part) * (.6 + 3. * there);
  }
  return light;
}
`;
