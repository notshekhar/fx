/**
 * What is behind the planet: the real sky towards the middle of the Milky Way,
 * with sharp stars over it, and on the planet's own night a falling star and northern lights.
 */
export const SKY = `
/** Points of light, as sharp as the screen can show: very many faint, very few bright, and thickest along the Milky Way. */
vec3 starfield(vec2 q, float crowd) {
  vec3 light = vec3(0.);
  for (int layer = 0; layer < 4; layer++) {
    float deep = float(layer);
    float scale = 13. * pow(2.15, deep);
    vec2 at_ = turned(deep * .7 + .3) * (q + camera() * .11 / (1. + deep)) * scale + deep * 17.3;
    vec2 cell = floor(at_);
    float there = hash(cell + deep * 71.);
    // The gas moves behind them, so how many there are changes all the time: they come and go softly.
    float shown = smoothstep(0., .08, .16 + deep * .07 + crowd * (.5 + deep * .5) - there);
    if (shown <= 0.) continue;
    vec2 place = (vec2(hash(cell + 3.7), hash(cell + 9.1)) - .5) * .86;
    float pixels = length(fract(at_) - .5 - place) / scale * size.y;
    // Every step fainter has several times as many stars in it, as in the real sky.
    float bright = (.10 + .90 * pow(hash(cell + 21.3), 7.)) / (1. + deep * .75);
    float point = exp(-pixels * pixels / (1.1 + bright * 1.8)) * min(bright * 1.7, 1.);
    float bloom = bright * bright * .16 / (1. + pixels * pixels * .22) * smoothstep(14., 5., pixels);
    float heat = hash(cell + 5.);
    vec3 tint = heat < .16 ? vec3(1., .80, .60) : heat < .5 ? vec3(1., .95, .88) : vec3(.80, .88, 1.);
    light += shown * (point + bloom) * (.9 + .1 * sin(time * (.8 + there * 9.) + heat * 40.)) * tint;
  }
  return light;
}
/** One falling star every few seconds, each from its own place. */
vec3 meteor(vec2 p) {
  float turn = floor(time / 3.1), part = fract(time / 3.1) * 3.4;
  if (part > 1.) return vec3(0.);
  vec2 way = normalize(vec2(.88, -.36));
  vec2 from = vec2(hash(vec2(turn, 3.)) * 1.3 - 1., .1 + hash(vec2(turn, 8.)) * .36);
  vec2 seen = p - from - way * part * .75;
  float behind = -dot(seen, way), beside = abs(dot(seen, vec2(-way.y, way.x)));
  float tail = smoothstep(.24, 0., behind) * smoothstep(-.002, .002, behind);
  return vec3(.72, .86, 1.) * tail * tail * exp(-beside * 900.) * sin(part * 3.1416) * 1.3;
}
/** Curtains hanging over the horizon, green at the foot and violet at the top. */
vec3 northernLights(vec2 p, float t) {
  vec3 light = vec3(0.);
  float horizon = y + sqrt(max(0., radius * radius - (p.x - x) * (p.x - x)));
  for (int layer = 0; layer < 2; layer++) {
    float sheet = float(layer) * 9.;
    float fold = (noise(vec3(p.x * 1.5 + sheet, t, sheet)) - .5) * .34 + (noise(vec3(p.x * 4.2, t * 1.7, sheet + 4.)) - .5) * .10;
    float height = p.y - horizon - .07 - float(layer) * .06 - fold;
    float ray = .3 + .7 * noise(vec3((p.x + fold * 1.4) * 30., t * 2.4, sheet));
    float curtain = smoothstep(-.012, .03, height) * exp(-max(height, 0.) * (7.5 - ray * 3.5));
    float drift = smoothstep(.34, .7, noise(vec3(p.x * 1.3 - t * 1.3, sheet + 2., t * .6)));
    vec3 tint = mix(vec3(.10, .95, .62), vec3(.30, .36, 1.), smoothstep(.02, .22, height));
    light += tint * curtain * ray * drift * (.62 - float(layer) * .2);
  }
  return light;
}
/** It belongs to the screen, not to the window: that opens on to it, and does not carry it along. */
vec3 sky(vec2 p) {
  vec2 q = (gl_FragCoord.xy - size * .5) / size.y;
  vec3 galaxy_ = milkyWay(q);
  float crowd = dot(galaxy_, vec3(.4));
  vec3 night = vec3(.0035, .0045, .009) + (galaxy_ + starfield(q, crowd) + passingStars(q)) * stars;
  if (aurora > .001) night += (northernLights(p, time * .18) + meteor(p)) * aurora;
  return night;
}
`;
