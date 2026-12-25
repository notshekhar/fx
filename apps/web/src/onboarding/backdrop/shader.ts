/**
 * One picture for the whole page: the "o" painted on the desktop, the space that
 * spreads out of it, the planet it becomes the ring of, and the window.
 */
import { DEPTH } from "./shader/depth";
import { GALAXY } from "./shader/galaxy";
import { MOONS } from "./shader/moons";
import { NOISE } from "./shader/noise";
import { PLANET } from "./shader/planet";
import { RING, RING_PLACE } from "./shader/ring";
import { SKY } from "./shader/sky";
import { UNIFORMS } from "./shader/uniforms";
import { WINDOW } from "./shader/window";

export const VERTEX = `attribute vec2 at; void main() { gl_Position = vec4(at, 0., 1.); }`;

const COMPOSE = `
/** Premultiplied colours, one laid on the other. */
vec4 over(vec4 top, vec4 below) { return top + below * (1. - top.a); }
`;

/** GLSL wants a function before its first use, so the order here is the order they need each other in. */
export const FRAGMENT = `#extension GL_EXT_shader_texture_lod : require
${UNIFORMS}${NOISE}${COMPOSE}${DEPTH}${RING_PLACE}${GALAXY}${SKY}${RING}${PLANET}${MOONS}${WINDOW}`;
