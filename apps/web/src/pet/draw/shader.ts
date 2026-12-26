/** Works out for every pixel how far it is from the pet, what covers what, and which ink it gets. */

/** The most shapes and marks one pet is painted with. */
export const MOST_SHAPES = 36;
export const MOST_MARKS = 24;

/** One triangle that covers the whole sheet. */
export const SHEET_SHADER = `#version 300 es
out vec2 spot;
void main() {
  spot = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0;
  gl_Position = vec4(spot, 0, 1);
  spot.y = -spot.y;
}`;

export const FUR_SHADER = `#version 300 es
precision highp float;
uniform vec4 from[${MOST_SHAPES}]; // x, y, radius, group
uniform vec4 to[${MOST_SHAPES}];   // x, y, radius, blend
uniform vec3 look[${MOST_SHAPES}]; // tone, crease, shade
uniform vec4 markFrom[${MOST_MARKS}];
uniform vec4 markTo[${MOST_MARKS}];   // x, y, radius, ink
uniform int shapes, marks;
uniform float sheet, pixel, edge;
uniform vec2 middle;
uniform vec3 base, inks[3], creaseInk, edgeInk;
in vec2 spot;
out vec4 ink;

float cone(vec2 p, vec4 a, vec4 b) {
  p -= a.xy;
  vec2 line = b.xy - a.xy;
  float h = dot(line, line), r = a.z - b.z;
  if (h <= r * r + 1e-5) return min(length(p) - a.z, length(p - line) - b.z);
  vec2 q = vec2(abs(dot(p, vec2(line.y, -line.x))), dot(p, line)) / h;
  vec2 c = vec2(sqrt(h - r * r), r);
  float k = c.x * q.y - c.y * q.x, n = dot(q, q);
  if (k < 0.0) return sqrt(h * n) - a.z;
  if (k > c.x) return sqrt(h * (n + 1.0 - 2.0 * q.y)) - b.z;
  return dot(c, q) - a.z;
}

/* Joins two shapes with a soft neck between them, and mixes what they look like the same way. */
vec4 join(vec4 one, vec4 two, float soft) {
  float h = clamp(0.5 + 0.5 * (two.x - one.x) / soft, 0.0, 1.0);
  vec4 both = mix(two, one, h);
  // Shapes flow into each other, colours of fur meet at a clear edge.
  both.y = mix(two.y, one.y, clamp(0.5 + (two.x - one.x) / min(soft, 0.35), 0.0, 1.0));
  both.x -= soft * h * (1.0 - h);
  return both;
}

void main() {
  vec2 p = middle + spot * sheet * 0.5;
  vec4 all = vec4(99.0, 0.0, 0.0, 0.0), part = all; // distance, tone, crease, shade
  float line = 0.0, top = -1.0;
  for (int i = 0; i < shapes; i++) {
    part = join(part, vec4(cone(p, from[i], to[i]), look[i]), to[i].w);
    bool isLast = i + 1 == shapes || from[min(i + 1, shapes - 1)].w != from[i].w;
    if (!isLast) continue;
    float covers = smoothstep(pixel, -pixel, part.x);
    float rim = (1.0 - smoothstep(0.1, 0.1 + pixel * 1.4, abs(part.x + 0.12))) * part.z * smoothstep(0.4, 2.4, -all.x);
    line = max(line * (1.0 - covers), rim);
    if (part.x < 0.0) top = from[i].w;
    vec4 over = mix(all, part, covers);
    all = join(all, part, 2.2);
    all.yw = mix(all.yw, over.yw, step(all.x, 0.0) * covers);
    part = vec4(99.0, 0.0, 0.0, 0.0);
  }
  vec3 color = all.y > 0.0 ? mix(base, inks[0], min(all.y, 1.0)) : mix(base, inks[1], min(-all.y, 1.0));
  for (int i = 0; i < marks; i++) if (markFrom[i].w == top) {
    // An ink's fraction is how soft the mark's edge is.
    float soft = pixel + fract(markTo[i].w) * 4.0;
    color = mix(color, inks[int(markTo[i].w)], smoothstep(soft, -soft, cone(p, markFrom[i], markTo[i])));
  }
  color = mix(color * (1.0 - 0.13 * all.w), creaseInk, line * 0.75);
  float inside = smoothstep(pixel, -pixel, all.x);
  float shown = smoothstep(pixel, -pixel, all.x - edge);
  ink = vec4(mix(edgeInk, color, inside) * shown, shown);
}`;
