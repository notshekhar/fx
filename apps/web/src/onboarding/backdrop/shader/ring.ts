/** Where the ring lies, in planet radii; what goes round it is measured by it too. */
export const RING_IN = 1.42;
export const RING_OUT = 2.45;
/** Half the width of the stroke's picture, in planet radii: its "o" then lies where the ring does. */
export const STROKE_REACH = 2.71;

export const RING_PLACE = `
const float RING_IN = ${RING_IN}, RING_OUT = ${RING_OUT}, TURN = 6.2831853;
/** Where the brush is set down, a little left of the top; it goes round clockwise. */
const float STROKE_START = 2.09;
const float STROKE_REACH = ${STROKE_REACH};
float alongStroke(vec2 way) { return mod(STROKE_START - atan(way.y, way.x), TURN); }
`;

/**
 * The ring: the icon's own brush stroke, and what it turns into, a planet's
 * ring with bands, gaps, ice that sparkles, and grains that travel faster the closer in they are.
 */
export const RING = `
uniform sampler2D stroke;
const float DUST_RING = 2.86;

/** How far round the brush has come. It ends beyond the whole turn, so that its ragged front is off the paper too. */
float brushAt() { return paint * (TURN + .9) - .2; }

/** Fades in from where the brush is set down. */
float softBeginning(vec2 way) { return smoothstep(0., .8, alongStroke(way)); }

/** The icon's stroke as far as it is painted, premultiplied. */
vec4 brushStroke(vec2 plane, float ragged) {
  vec2 at = plane / STROKE_REACH * .5 + .5;
  if (at.x < 0. || at.y < 0. || at.x > 1. || at.y > 1.) return vec4(0.);
  float front = brushAt() - ragged * .3;
  return texture2D(stroke, at) * smoothstep(front, front - .16, alongStroke(plane));
}

/** How dense the closed ring is, from its inner edge (0) to its outer one (1). */
float bands(float across) {
  float wide = noise(vec3(across * 9., 3., 1.)), narrow = noise(vec3(across * 34., 5., 2.)), fine = noise(vec3(across * 120., 7., 3.));
  float dense = .30 + wide * narrow * 1.75 + (fine - .5) * .5;
  dense *= 1. - .94 * exp(-pow((across - .645) / .021, 2.));
  dense *= 1. - .80 * exp(-pow((across - .885) / .009, 2.));
  return clamp(dense * (.4 + .6 * smoothstep(0., .25, across)), 0., 1.);
}

/** How much of the closed ring is there at a point of its own plane, in planet radii. */
float ringCover(vec2 way, float across, float hair, float fine) {
  float ragged = across + (fine - .5) * .008;
  float cover = smoothstep(-.01, .025, ragged) * smoothstep(1.01, .975, ragged);
  float front = brushAt() - hair * .22;
  float painted = smoothstep(front + .012, front - .012, alongStroke(way));
  // Half painted it has a beginning, which must not look cut off. Closed, it has none.
  painted *= mix(softBeginning(way), 1., smoothstep(TURN, TURN + .4, brushAt()));
  // There is a faint track where there is no paint yet: it shows how far a download has to go.
  return cover * max(painted, .2 * planet) * bands(across);
}

vec3 iceColour(vec2 way, float rho, float across, float fine) {
  vec3 colour = mix(vec3(.13, .17, .30), vec3(.33, .47, .74), smoothstep(0., .34, across));
  colour = mix(colour, vec3(.80, .86, .93), smoothstep(.22, .46, across) * smoothstep(.70, .52, across) * .72);
  colour = mix(colour, vec3(.42, .44, .66), smoothstep(.70, 1., across) * .6);
  vec2 orbit = turned(-time * .3 / pow(rho, 1.5)) * way;
  float clump = noise(vec3(orbit * 15., across * 52.));
  colour *= (.62 + .5 * clump + .3 * fine) * .92;
  vec2 grid = vec2(atan(orbit.y, orbit.x) * 150., across * 52.), cell = floor(grid);
  float seed = hash(cell);
  float glint = step(.965, seed) * pow(.5 + .5 * sin(time * (1.5 + seed * 40. - 38.) + seed * 900.), 10.) * smoothstep(.5, .05, length(fract(grid) - .5));
  return colour + vec3(.85, .95, 1.) * glint * 1.5;
}

/** The planet's ring at a point of its own plane, premultiplied. */
vec4 iceRing(vec2 plane) {
  float rho = length(plane);
  float across = (rho - RING_IN) / (RING_OUT - RING_IN);
  vec2 way = plane / rho;
  if (across > 1.06) {
    // Farther out, a thread of dust that the small moon keeps in line.
    float thread = exp(-pow((rho - DUST_RING) / .016, 2.));
    if (thread < .01) return vec4(0.);
    return vec4(.55, .74, 1., 1.) * thread * (.22 + .5 * noise(vec3(turned(-time * .06) * way * 5., 2.))) * planet;
  }
  if (across < -.06) return vec4(0.);
  float hair = noise(vec3(across * 62., way * 1.1));
  float fine = noise(vec3(across * 150., way * 2.6 + 5.));
  return vec4(iceColour(way, rho, across, fine), 1.) * ringCover(way, across, hair, fine);
}

/** Paint, ice, or on the way from one to the other; premultiplied. */
vec4 ringPaint(vec2 plane) {
  vec4 painted = whole < 1. ? brushStroke(plane, noise(vec3(length(plane) * 24., 3., 7.))) : vec4(0.);
  // The paint's ragged beginning goes first, or it would show through the ice as an edge.
  painted *= mix(1., softBeginning(plane), smoothstep(0., .4, whole));
  return mix(painted, whole > 0. ? iceRing(plane) : vec4(0.), whole);
}

/** The shadow wet paint throws on the desktop: soft, and a little below it. */
float strokeShadow(vec2 plane) {
  // Each point looks from its own angle: grain, where one angle for all would leave rings.
  float dark = 0., first = hash(gl_FragCoord.xy) * TURN;
  for (int i = 0; i < 12; i++) {
    float turn = first + float(i) * 2.399963, out_ = sqrt((float(i) + .5) / 12.) * .3;
    dark += brushStroke(plane + vec2(-.03, .13) + out_ * vec2(cos(turn), sin(turn)), .5).a;
  }
  return dark / 12.;
}
vec2 ringPlane(vec3 at, vec3 axis) { return vec2(at.x, dot(at, cross(axis, vec3(1., 0., 0.)))); }
`;
