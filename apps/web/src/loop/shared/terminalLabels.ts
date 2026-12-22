/** A terminal opened for one `!cmd`; `term-N` ids are used again, and these never are. */
const COMMAND_TERMINAL_PREFIX = "run-";

export const commandTerminalId = (unique: string): string => `${COMMAND_TERMINAL_PREFIX}${unique}`;

/**
 * Human-readable name for a terminal tab: the first shell is just "Terminal",
 * later ones are numbered ("Terminal 2") so tabs side by side stay apart.
 */
export function getTerminalLabel(terminalId: string): string {
  if (terminalId.startsWith(COMMAND_TERMINAL_PREFIX)) return "Terminal";
  const numericSuffix = /^term(?:inal)?-(\d+)$/i.exec(terminalId)?.[1];
  if (!numericSuffix) return terminalId;
  return numericSuffix === "1" ? "Terminal" : `Terminal ${numericSuffix}`;
}

/**
 * Client-side terminal id allocator. Ids are ALWAYS chosen by the client and sent explicitly
 * on every `terminal.open` / `terminal.attach` call — the server never allocates.
 *
 * Returns the lowest unused `term-N` id (starting at `term-1`), skipping any ids already in
 * `existingTerminalIds`.
 */
export function nextTerminalId(existingTerminalIds: ReadonlyArray<string>): string {
  const usedIds = new Set(existingTerminalIds.filter((id) => id.trim().length > 0));
  let nextIndex = 1;
  while (usedIds.has(`term-${nextIndex}`)) {
    nextIndex += 1;
  }

  return `term-${nextIndex}`;
}
