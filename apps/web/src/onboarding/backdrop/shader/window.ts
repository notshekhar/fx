/**
 * Puts it together. There is no window until setting up: the film is told in a
 * pool of space with soft, ragged edges, spread straight over the desktop. The
 * pool then draws together into a window of glass, and at the end it thins out like
 * mist, and oren itself is behind it.
 */
export const WINDOW = `
float boxDistance(vec2 p, vec2 reach, float corner) {
  vec2 q = abs(p) - reach + corner;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - corner;
}

/** The planet with its ring and moons, premultiplied; light is added on top. */
vec4 world(vec2 p, out vec3 light) {
  light = vec3(0.);
  mat2 unroll = turned(-roll);
  vec2 v = unroll * (p - vec2(x, y) - gaze * .022 * planet) / radius;
  if (dawn < .001 && length(v) > 3.6) return vec4(0.);
  vec3 sun = normalize(vec3(unroll * vec2(sunX, sunY), sunZ));
  vec3 axis = vec3(0., sqrt(1. - squash * squash), squash);
  vec2 plane = vec2(v.x, v.y / squash);
  vec4 ring = ringPaint(plane) * (1. - gone);
  if (planet > 0. && ring.a > 0.) {
    vec3 at = vec3(v, -v.y * axis.y / squash);
    float behind = dot(at, sun);
    float shadow = behind < 0. ? smoothstep(1.05, .92, length(at - sun * behind)) * planet : 0.;
    // Ice is brightest where it stands between us and the sun.
    ring.rgb *= (1. + .55 * planet * pow(max(dot(normalize(at), sun), 0.), 3.)) * (1. - shadow * .94);
  }
  if (planet <= 0.) return ring;
  vec4 globe = sphere(v, sun, axis);
  light = air(v, sun);
  vec4 far = moons(v, sun, -1.);
  bool ringBehind = squash > .999 || v.y > 0.;
  vec4 seen = ringBehind ? over(globe, over(ring, far)) : over(ring, over(globe, far));
  return over(moons(v, sun, 1.), seen);
}

/** How much of a point is space while there is no window. It is gone before the screen's edge, so no edge ever shows. */
float pool(vec2 p, vec2 screen) {
  if (space <= 0.) return 0.;
  float wisps = fbm(vec3(p * 2.1, time * .06), 5) - .48;
  float away = length(p / screen) + wisps * .36;
  vec2 side = abs(p) / screen;
  // It comes up as a haze, wide and thin, not as a small dark spot that grows.
  float reach = mix(.62, .9, space);
  return smoothstep(reach, reach * mix(.1, .58, space), away) * smoothstep(1., .66, max(side.x, side.y)) * smoothstep(0., .55, space);
}

/** The spark that falls out of nowhere and leads the brush round. */
vec4 sparkle(vec2 p) {
  float lit = smoothstep(0., .25, spark) * (1. - smoothstep(.72, .92, paint)) * (1. - whole);
  if (lit <= 0.) return vec4(0.);
  float angle = STROKE_START - max(brushAt() - .22, 0.);
  float falling = 1. - spark;
  vec2 fallsFrom = normalize(vec2(.78, .62));
  vec2 away = p - (RING_IN + RING_OUT) * .5 * radius * vec2(cos(angle), sin(angle)) - fallsFrom * falling * .62;
  // The tail is a blur of the same light, drawn out along the fall: nothing in it can have an edge.
  float beside = dot(away, vec2(-fallsFrom.y, fallsFrom.x)), behind = dot(away, fallsFrom);
  float drawn = behind > 0. ? behind / (1. + falling * 14.) : behind;
  float d = length(vec2(beside, drawn));
  float glow = (.00007 / (d * d + .00005) * exp(-d * 30.) + exp(-d * 34.) * .3) * lit;
  return vec4(vec3(.70, .86, 1.) * glow, min(glow * .7, 1.));
}

/** The window's edge is glass: it takes its light from where the pointer is. */
vec4 glassEdge(vec2 p, float d) {
  float pixel = 1. / unit;
  float caught = pow(max(dot(normalize(p / room + .0001), normalize(gaze + vec2(-.35, .8))), 0.), 3.);
  float line = smoothstep(1.7 * pixel, .5 * pixel, abs(d + pixel));
  vec3 light = vec3(.72, .86, 1.) * line * (.15 + .65 * caught);
  light += vec3(.35, .60, 1.) * exp(min(d, 0.) * 46.) * step(d, 0.) * caught * .16;
  return vec4(light, line * .3);
}

/** How far space has thinned out, for oren to show. It goes in drifts, everywhere at once, so that no edge crosses the screen. */
float thinned(vec2 p) {
  float drift = min(fbm(vec3(p * 1.7, time * .2), 4), .75) * .52;
  return smoothstep(drift, drift + .55, melt);
}

/** Space with a part of it melted away. Night half gone over a white page is only grey: there it turns into a blue day first. */
vec4 melted(vec4 color, float part) {
  color.rgb = mix(color.rgb, vec3(.56, .75, 1.) * color.a, day * smoothstep(0., .55, part));
  return color * (1. - part);
}

void main() {
  vec2 p = (gl_FragCoord.xy - size * .5) / unit, screen = size * .5 / unit;

  // As the pool draws together its edge hardens, until it is the window's.
  float settled = smoothstep(.35, 1., open);
  float edge = mix(.30, 1.2 / unit, settled);
  vec2 way = normalize(p + .0001);
  float loosened = (noise(vec3(way * 1.7, time)) - .5) * .16 * (1. - settled);
  // A window as large as the screen has no corners and no edge.
  float framed = smoothstep(0., .03, screen.y - room.y);
  float d = boxDistance(p, room * mix(1.12, 1., settled), mix(.3, corner * framed, settled)) + loosened - .004 * (1. - framed);
  float cover = mix(pool(p, screen), smoothstep(edge, -edge, d), smoothstep(0., .7, open));

  vec2 o = p - vec2(x, y);
  vec4 color = vec4(0.);
  if (whole < 1. && open <= 0. && length(o) < radius * 3.4) color.a = strokeShadow(turned(-roll) * o / radius) * .34 * (1. - whole);
  color = over(vec4(0., 0., 0., exp(-max(d + .012, 0.) * 13.) * .5 * settled), color);
  // Never brighter than white: what is cleared from it has to fade evenly.
  if (cover > 0.) color = over(vec4(min(sky(p), 1.), 1.) * cover, color);
  color += glassEdge(p, d) * smoothstep(.9, 1., open) * framed;

  if (melt > 0.) color = melted(color, thinned(p));

  vec3 light;
  float kept = mix(cover, 1., loose);
  if (kept > 0.) {
    color = over(world(p, light) * kept, color);
    color.rgb += light * kept;
  }
  vec4 lit = sparkle(p);
  color = vec4(color.rgb + lit.rgb, max(color.a, lit.a));
  color.rgb += (hash(gl_FragCoord.xy + fract(time) * 61.) - .5) / 170. * color.a;
  gl_FragColor = vec4(min(color.rgb, 1.), min(1., color.a));
}
`;
