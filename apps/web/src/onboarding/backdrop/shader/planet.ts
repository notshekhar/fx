/**
 * Oren itself: emerald land, blue flower fields that glow after dark, weather, and thin air.
 *
 * Its ground and its clouds are satellite pictures of ours, or it would look drawn against the real sky.
 * They are mirrored and pulled out of shape until no coast is one we know.
 * land.webp and clouds.webp: NASA Earth Observatory, Blue Marble Next Generation (Reto Stöckli) and Blue Marble.
 */
export const PLANET = `
uniform sampler2D land, clouds;

/** Where on a map of the whole world a point of the unit sphere is. */
vec2 chart(vec3 q) { return vec2(atan(-q.z, q.x) / TURN + .5, asin(clamp(q.y, -1., 1.)) / TURN * 2. + .5); }
/** Oren's own geography. */
vec3 reshaped(vec3 q) {
  vec3 pull = vec3(fbm(q * 1.4 + 3., 3), fbm(q * 1.4 + 11., 3), fbm(q * 1.4 + 19., 3)) - .44;
  return normalize(q + pull * vec3(1.2, .7, 1.2));
}

/** The ground's colour in linear light. alpha: how much it is flower field, which glows at night. */
vec4 ground(vec3 q, vec3 at_, float blur, out float water) {
  vec3 seen = texture2DLodEXT(land, chart(at_), blur).rgb;
  water = smoothstep(.05, .13, seen.b - seen.r);
  float bright = dot(seen, vec3(.3, .6, .1));
  float ice = smoothstep(.62, .8, bright) * smoothstep(.16, .06, seen.r - seen.b);
  // Where ours is desert, Oren is meadow: there is no sand on it.
  float arid = smoothstep(.10, .30, seen.r - seen.b);
  vec3 color = seen * seen * mix(vec3(.52, 1.12, .84), vec3(.30, .66, .50), arid);
  float field = smoothstep(.42, .55, fbm(q * 3.1 + 20., 5) + arid * .07);
  color = mix(color, (bright * bright + .02) * vec3(.30, .52, 1.75), field * .9);
  color = mix(color, seen * seen, ice);
  field *= (1. - water) * (1. - ice);
  color = mix(color, vec3(.004, .017, .052) + color * .55, water);
  return vec4(color, field);
}

/** The clouds of the picture, frayed finer than the picture is. */
float cloudsAt(vec3 q, float blur, float frayed) {
  q.xz = turned(time * .006 + 2.1) * q.xz;
  float thick = texture2DLodEXT(clouds, chart(q), blur).r;
  return smoothstep(.16, .92, thick + frayed * smoothstep(.05, .35, thick));
}

/** The lights over a pole, on its dark side. */
vec3 polarLight(vec3 q) {
  float edge = .80 + (noise(q * 4. + time * .12) - .5) * .10;
  float band = exp(-pow((abs(q.y) - edge) * 17., 2.));
  return mix(vec3(.10, .95, .60), vec3(.25, .45, 1.), smoothstep(.76, .9, abs(q.y))) * band * (.3 + .9 * noise(vec3(q.xz * 24., time * .4)));
}

/** The ring's shadow, across the planet. */
float ringShade(vec3 n, vec3 sun, vec3 axis) {
  float toRing = -dot(n, axis) / dot(sun, axis);
  if (toRing <= 0.) return 1.;
  vec2 crossed = ringPlane(n + sun * toRing, axis);
  float across = (length(crossed) - RING_IN) / (RING_OUT - RING_IN);
  return across > 0. && across < 1. ? 1. - ringCover(crossed, across, .3, .5) * .7 : 1.;
}

/** Premultiplied. \`v\` is in planet radii from its centre, \`axis\` its pole and its ring's normal. */
vec4 sphere(vec2 v, vec3 sun, vec3 axis) {
  float r = length(v), edge = 1.4 / (radius * unit);
  if (r > 1. + edge) return vec4(0.);
  vec3 n = vec3(v, sqrt(max(0., 1. - r * r)));
  vec3 side = vec3(1., 0., 0.), front = cross(side, axis);
  mat2 spin = turned(time * .025 + 3.8);
  vec3 q = vec3(dot(n, side), dot(n, axis), dot(n, front));
  vec3 s = vec3(dot(sun, side), dot(sun, axis), dot(sun, front));
  // Coming down to the horizon, the ground turns too, so it is green country below and not the ice.
  mat2 descent = turned(smoothstep(.3, 1.1, radius) * 1.25);
  q.yz = descent * q.yz;
  s.yz = descent * s.yz;
  q.xz = spin * q.xz;
  s.xz = spin * s.xz;
  // Towards the edge the ground is seen at a slant, and more of the map falls on one pixel.
  float blur = max(log2(4096. / TURN / (radius * unit * max(n.z, .16))), 0.);
  float water;
  vec4 base = ground(q, reshaped(q), blur, water);
  float frayed = (fbm(q * 26., 4) - .47) * .5;
  float cloud = cloudsAt(q, max(blur - 1., 0.), frayed);
  // Clouds stand above the ground: their shadow falls a little way from them.
  float overcast = cloudsAt(normalize(q + s * .012), max(blur - .5, 0.), frayed);
  float facing = dot(n, sun);
  vec3 daylight = vec3(1., .96, .90) * max(facing + .03, 0.) * ringShade(n, sun, axis) * 3.1;
  vec3 color = base.rgb * daylight * (1. - overcast * .6);
  vec3 halfway = normalize(sun + vec3(0., 0., 1.));
  color += daylight * vec3(.9, .85, .75) * pow(max(dot(n, halfway), 0.), 60.) * water * .16;
  color = mix(color, daylight * .50 * (.72 + .28 * cloud), cloud * .94);
  // The last light has come a long way through the air: it is red.
  float dusk = exp(-pow((facing - .03) * 13., 2.));
  color += vec3(.34, .10, .035) * dusk * (.03 + cloud * .22);
  float dark = 1. - smoothstep(-.14, .06, facing);
  float sparkle = .25 + 1.6 * pow(noise(q * 70.), 2.) + 3. * pow(noise(q * 330.), 7.);
  color += vec3(.012, .085, .62) * base.a * dark * (1. - cloud * .8) * sparkle;
  color += polarLight(q) * dark * .4;
  // Starlight: enough to tell land from sea.
  color += (base.rgb * .05 + cloud * .004) * vec3(.6, .8, 1.3) * dark;
  // Air lies over all of it, and there is most of it to look through at the edge.
  float haze = .035 + .75 * pow(1. - n.z, 3.4);
  color += vec3(.10, .27, .72) * haze * smoothstep(-.18, .7, facing) * 1.25;
  color = sqrt(1. - exp(-color * 1.25));
  // It waits for space to be dark behind it: over the bare desktop it would look like a bubble.
  float shown = smoothstep(.25, .8, planet) * smoothstep(1. + edge, 1. - edge, r);
  return vec4(color, 1.) * shown;
}

/** Light outside the disc: added, never covering what is behind it. */
vec3 air(vec2 v, vec3 sun) {
  float r = length(v);
  float out_ = max(r - 1., 0.) * radius;
  vec2 way = v / max(r, .001);
  float side = smoothstep(-.45, .75, dot(vec3(way, 0.), sun));
  vec3 glow = vec3(.26, .52, 1.) * (exp(-out_ * 150.) * .62 + exp(-out_ * 34.) * .13) * side * planet * step(1., r);
  if (dawn < .001) return glow;
  vec2 rise = normalize(sun.xy) * 1.002;
  float from = length(v - rise) * radius;
  float line = exp(-abs(r - 1.) * radius * 130.) * exp(-from * 2.6);
  float bloom = .0042 / (from * from + .0021) * smoothstep(.93, 1.02, r) + exp(-from * 5.) * .55;
  // Rays that turn slowly, broken by the hills they come over.
  float ray = pow(noise(vec3(normalize(v - rise + .0001) * 5., time * .12)), 2.) * exp(-from * 3.2) * smoothstep(.99, 1.03, r);
  return glow + dawn * (line * vec3(.75, .88, 1.) * 2.2 + ray * vec3(.45, .68, 1.) * .9 + bloom * mix(vec3(.32, .58, 1.), vec3(1., .95, .88), exp(-from * 11.)));
}
`;
