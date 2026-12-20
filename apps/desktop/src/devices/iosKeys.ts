/**
 * Text as US-keyboard key presses for the iOS Simulator: each character's
 * HID usage code (USB HID Usage Tables, Keyboard page 0x07) and whether it
 * needs Shift. The Simulator's hardware keyboard reads them like a real one.
 */

export interface KeyPress {
  readonly usage: number;
  readonly shift: boolean;
}

const RETURN = 0x28;
const DELETE = 0x2a;
const TAB = 0x2b;
const SPACE = 0x2c;

/** Unshifted and shifted characters of the keys between Space and the letters' row ends. */
const SYMBOL_KEYS: ReadonlyArray<readonly [usage: number, plain: string, shifted: string]> = [
  [0x1e, "1", "!"],
  [0x1f, "2", "@"],
  [0x20, "3", "#"],
  [0x21, "4", "$"],
  [0x22, "5", "%"],
  [0x23, "6", "^"],
  [0x24, "7", "&"],
  [0x25, "8", "*"],
  [0x26, "9", "("],
  [0x27, "0", ")"],
  [0x2d, "-", "_"],
  [0x2e, "=", "+"],
  [0x2f, "[", "{"],
  [0x30, "]", "}"],
  [0x31, "\\", "|"],
  [0x33, ";", ":"],
  [0x34, "'", '"'],
  [0x35, "`", "~"],
  [0x36, ",", "<"],
  [0x37, ".", ">"],
  [0x38, "/", "?"],
];

const KEYS: ReadonlyMap<string, KeyPress> = new Map<string, KeyPress>([
  ["\n", { usage: RETURN, shift: false }],
  ["\b", { usage: DELETE, shift: false }],
  ["\t", { usage: TAB, shift: false }],
  [" ", { usage: SPACE, shift: false }],
  ...Array.from({ length: 26 }, (_, index): Array<[string, KeyPress]> => {
    const letter = String.fromCharCode(97 + index);
    return [
      [letter, { usage: 0x04 + index, shift: false }],
      [letter.toUpperCase(), { usage: 0x04 + index, shift: true }],
    ];
  }).flat(),
  ...SYMBOL_KEYS.flatMap(([usage, plain, shifted]): Array<[string, KeyPress]> => [
    [plain, { usage, shift: false }],
    [shifted, { usage, shift: true }],
  ]),
]);

/** The key presses that type `text`; throws on a character a US keyboard has no key for. */
export function keyPressesFor(text: string): KeyPress[] {
  return [...text].map((character) => {
    const press = KEYS.get(character);
    if (!press) throw new Error(`can't type ${JSON.stringify(character)} on the iOS Simulator: only US-keyboard characters can be typed`);
    return press;
  });
}
