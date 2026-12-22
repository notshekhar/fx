/**
 * Lists the window keeps for every thread, wherever it runs: read once, then
 * kept current by news. A machine that was away announced nothing, so the
 * list is read again whenever one comes online.
 */
import { onMachineOnline } from "./machines";

/**
 * Reads now and on every machine's return. `apply` gets the answer and the
 * ids `noteChange` was told about while it was on its way: news about those is newer
 * than the answer. A read that fails leaves the list as it was.
 */
export function keepReading<T>(read: () => Promise<T>, apply: (answer: T, changedSince: ReadonlySet<string>) => void): (id: string) => void {
  let changed = new Set<string>();
  const refresh = async () => {
    const since = new Set<string>();
    changed = since;
    const answer = await read().catch(() => null);
    // A later read has begun: its answer is the one to go by.
    if (answer !== null && changed === since) apply(answer, since);
  };
  onMachineOnline(() => void refresh());
  void refresh();
  return (id) => changed.add(id);
}
