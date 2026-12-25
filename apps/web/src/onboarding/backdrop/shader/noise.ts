/** The randomness everything in the picture is painted with. */
export const NOISE = `
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float hash(vec3 p) {
  p = fract(p * .1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3. - 2. * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}
float fbm(vec3 p, int octaves) {
  float sum = 0., weight = .5;
  for (int i = 0; i < 7; i++) {
    if (i >= octaves) break;
    sum += weight * noise(p);
    p = p * 2.03 + vec3(3.1, 1.7, 5.3);
    weight *= .5;
  }
  return sum;
}
mat2 turned(float angle) { float c = cos(angle), s = sin(angle); return mat2(c, s, -s, c); }
`;
