/** What went wrong, for a person to read. */
export function errorText(cause: unknown): string {
  return (cause instanceof Error ? cause.message : String(cause)).replace(/^Error: /, "");
}
