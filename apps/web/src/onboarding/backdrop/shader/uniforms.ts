import { LOOK_KEYS } from "../looks";

/** What every shader of the picture is told: the screen, the moment, and the look. */
export const UNIFORMS = `
precision highp float;
uniform vec2 size, room, gaze;
uniform float unit, corner, time, travelled;
uniform float ${LOOK_KEYS.join(", ")};
`;
