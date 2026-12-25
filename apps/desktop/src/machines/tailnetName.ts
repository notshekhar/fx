/**
 * This machine's name on the tailnet, which is also its address there.
 *
 * Chosen once and kept: macOS renames a computer by itself ("MacBook-Pro-2")
 * when another on the network has its name, and with the address gone the
 * machines paired with it would no longer find it.
 */
import type { Store } from "../store/index.js";

const NAME_KEY = "machines.tailnetName";
const PREFIX = "oren-";

export function tailnetName(settings: Pick<Store["settings"], "get" | "set">, computerName: string): string {
  const kept = settings.get<string>(NAME_KEY);
  if (kept) return kept;
  const name = `${PREFIX}${computerName}`;
  settings.set(NAME_KEY, name);
  return name;
}

/** Whether a device on the tailnet is an oren, going by the name it gave itself. */
export const isOrenName = (name: string): boolean => name.startsWith(PREFIX);
