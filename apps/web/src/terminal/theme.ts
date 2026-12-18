/**
 * The terminal's colours, read off the app rather than written down here.
 *
 * Every colour comes from the panel's own computed style, so the theme owns
 * all of them (`.terminal-panel` in index.css). Hardcoding them is what made
 * the terminal look like a different application: the app's palette moved and
 * the terminal kept the greys it was born with.
 */
import { CURSOR_DARK_TERMINAL_PALETTE } from "../themes/cursorDark";
import { activePalette } from "../themes/palette";
import type { TerminalColor, TerminalTheme } from "./xterm/surface";

function parseTerminalColor(value: string, fallback: TerminalColor): TerminalColor {
  if (typeof document === "undefined") return fallback;

  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return fallback;

  context.clearRect(0, 0, 1, 1);
  context.fillStyle = value;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
  if (alpha === 0) return fallback;

  return {
    r: red ?? fallback.r,
    g: green ?? fallback.g,
    b: blue ?? fallback.b,
  };
}

function normalizeComputedColor(value: string | null | undefined, fallback: string): string {
  const normalizedValue = value?.trim().toLowerCase();
  if (
    !normalizedValue ||
    normalizedValue === "transparent" ||
    normalizedValue === "rgba(0, 0, 0, 0)" ||
    normalizedValue === "rgba(0 0 0 / 0)"
  ) {
    return fallback;
  }
  return value ?? fallback;
}

/** `#rrggbb` -> the renderer's color triple. */
function hexColor(value: string): TerminalColor {
  return {
    r: Number.parseInt(value.slice(1, 3), 16),
    g: Number.parseInt(value.slice(3, 5), 16),
    b: Number.parseInt(value.slice(5, 7), 16),
  };
}

/**
 * ANSI 0-15 for the app's dark theme.
 *
 * VS Code's terminal defaults (`ansiColorMap` in its terminalColorRegistry).
 * The app's surfaces are their own charcoal rather than VS Code's grays, but
 * the ANSI sixteen are worth taking as-is: Ghostty's own palette — the muted
 * Tomorrow Night colors this replaced — was mixed for a black terminal and
 * went flat on a lifted panel, and its yellows and greens were close enough in
 * value to be hard to tell apart in `git status` output.
 *
 * Black stays #000000 even though it disappears against the panel; every
 * terminal has that property, and programs that use color 0 use it as a
 * background, where it still reads.
 */
const CURSOR_DARK_TERMINAL = CURSOR_DARK_TERMINAL_PALETTE.map(hexColor);

const DARK_TERMINAL_PALETTE = [
  "#000000",
  "#cd3131",
  "#0dbc79",
  "#e5e510",
  "#2472c8",
  "#bc3fbc",
  "#11a8cd",
  "#e5e5e5",
  "#666666",
  "#f14c4c",
  "#23d18b",
  "#f5f543",
  "#3b8eea",
  "#d670d6",
  "#29b8db",
  "#e5e5e5",
].map(hexColor);

/**
 * ANSI 0-15 for the app's light theme.
 *
 * A dark-background palette on a white surface is the whole light-mode
 * complaint: Ghostty's default `yellow` (#f0c674), `green` (#b5bd68) and both
 * whites (#c5c8c6 / #eaeaea) are pale enough to vanish, so anything using them
 * — a prompt, `git status`, npm's warnings — read as blank space.
 *
 * These are VS Code's Light+ terminal colors, which are designed for exactly
 * this background, with two changes: bright green is darkened (#14ce14 is
 * fluorescent on white) and bright white pulled down from #a5a5a5, which is
 * unreadable as text. Both whites stay light enough to still work as a
 * BACKGROUND, since programs use 7/15 for both.
 */
const LIGHT_TERMINAL_PALETTE = [
  "#24292f",
  "#cd3131",
  "#00875f",
  "#946b00",
  "#0451a5",
  "#a626a4",
  "#0b7285",
  "#6e7781",
  "#57606a",
  "#c5221f",
  "#0f9d58",
  "#8a6100",
  "#1a63c4",
  "#8f39a8",
  "#0e7490",
  "#8b949e",
].map(hexColor);

/** The first colour in `candidates` that is actually painted, else `fallback`. */
function firstPaintedColor(candidates: ReadonlyArray<string>, fallback: string): string {
  return candidates.reduceRight(
    (next, candidate) => normalizeComputedColor(candidate, next),
    fallback,
  );
}

function ansiPalette(isDark: boolean): readonly TerminalColor[] {
  if (!isDark) return LIGHT_TERMINAL_PALETTE;
  return activePalette() === "cursor-dark" ? CURSOR_DARK_TERMINAL : DARK_TERMINAL_PALETTE;
}

/**
 * The theme for a terminal mounted inside `.terminal-panel`.
 *
 * The last-resort fallbacks are plain black and white — they only apply if the
 * document has no styles at all, and a wrong guess there is more misleading
 * than an obvious one.
 */
export function terminalThemeFromApp(mountElement?: HTMLElement | null): TerminalTheme {
  const isDark = document.documentElement.classList.contains("dark");
  const panelStyles = getComputedStyle(mountElement?.closest(".terminal-panel") ?? document.body);
  const bodyStyles = getComputedStyle(document.body);
  const rootStyles = getComputedStyle(document.documentElement);
  const black = { r: 0, g: 0, b: 0 };
  const white = { r: 255, g: 255, b: 255 };
  const background = firstPaintedColor(
    [
      panelStyles.backgroundColor,
      bodyStyles.backgroundColor,
      rootStyles.getPropertyValue("--background"),
    ],
    isDark ? "rgb(0, 0, 0)" : "rgb(255, 255, 255)",
  );
  const foreground = firstPaintedColor(
    [panelStyles.color, bodyStyles.color, rootStyles.getPropertyValue("--foreground")],
    isDark ? "rgb(255, 255, 255)" : "rgb(0, 0, 0)",
  );
  // The cursor is the terminal foreground unless the theme names one, which is
  // also what VS Code does — it leaves terminalCursor.foreground unset. A block
  // cursor draws its glyph in the background color, so this reads either way.
  const cursor = firstPaintedColor([panelStyles.getPropertyValue("--terminal-cursor")], foreground);

  return {
    background: parseTerminalColor(background, isDark ? black : white),
    foreground: parseTerminalColor(foreground, isDark ? white : black),
    cursor: parseTerminalColor(cursor, isDark ? white : black),
    // Filled behind the glyphs rather than over them, so a translucent value
    // composites against the cell and the text on top keeps its own color.
    selectionBackground: firstPaintedColor(
      [panelStyles.getPropertyValue("--terminal-selection")],
      isDark ? "rgba(255, 255, 255, 0.22)" : "rgba(0, 0, 0, 0.16)",
    ),
    palette: ansiPalette(isDark),
  };
}
