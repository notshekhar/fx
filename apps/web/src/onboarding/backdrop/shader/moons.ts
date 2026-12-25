/** Oren's two moons: a small icy one that keeps the dust ring in line, and a warm one on a wider path. */
export const MOONS = `
/** One moon, premultiplied. \`v\` in planet radii, \`flatness\` how edge-on its path is seen. */
vec4 moon(vec2 v, vec3 sun, float orbit, float size, float phase, float flatness, vec3 tint) {
  vec2 middle = orbit * vec2(cos(phase), sin(phase) * flatness);
  vec2 m = (v - middle) / size;
  float r = length(m), edge = 1.4 / (radius * unit * size);
  if (r > 1. + edge) return vec4(0.);
  vec3 n = vec3(m, sqrt(max(0., 1. - r * r)));
  float craters = noise(n * 3.4 + orbit) * .6 + noise(n * 10. + orbit) * .4;
  vec3 at = vec3(middle, -sin(phase) * orbit * sqrt(1. - flatness * flatness));
  float behind = dot(at, sun);
  float eclipsed = behind < 0. ? smoothstep(1.06, .9, length(at - sun * behind)) : 0.;
  float day = smoothstep(-.05, .6, dot(n, sun)) * (1. - eclipsed * .92);
  vec3 color = tint * (.45 + craters) * (day * 1.3 + .018) + vec3(.05, .12, .30) * pow(1. - n.z, 2.) * .5;
  return vec4(color, 1.) * smoothstep(1. + edge, 1. - edge, r) * planet;
}
/** The moons on the near half of their paths (\`near\` 1), or on the far half (-1). */
vec4 moons(vec2 v, vec3 sun, float near) {
  float icy = time * .21 + 3.7, warm = time * .13 + 5.4;
  vec4 seen = vec4(0.);
  if (sin(icy) * near < 0.) seen = moon(v, sun, DUST_RING, .075, icy, squash, vec3(.80, .90, 1.));
  if (sin(warm) * near < 0.) seen = over(moon(v, sun, 3.35, .125, warm, squash * .55, vec3(.74, .45, .36)), seen);
  return seen;
}
`;
