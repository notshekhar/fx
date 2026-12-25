/** Machines this oren can work on, and the devices allowed to work on this one. */
import type { DatabaseSync } from "node:sqlite";

export interface MachineRow {
  /** The other oren's own id, which stays the same when its name changes. */
  readonly id: string;
  readonly name: string;
  /** Its name on the tailnet. */
  readonly host: string;
  /** What it gave this device when they paired. */
  readonly token: string;
}

export interface PairedDeviceRow {
  readonly id: string;
  readonly name: string;
  readonly pairedAt: number;
  readonly lastSeenAt: number;
}

const DEVICE_COLUMNS = "id, name, paired_at AS pairedAt, last_seen_at AS lastSeenAt";

export class Machines {
  readonly #db: DatabaseSync;
  readonly #now: () => number;

  constructor(db: DatabaseSync, now: () => number = Date.now) {
    this.#db = db;
    this.#now = now;
  }

  list(): MachineRow[] {
    return this.#db.prepare("SELECT id, name, host, token FROM machines ORDER BY added_at, id").all() as unknown as MachineRow[];
  }

  save(machine: MachineRow): void {
    this.#db
      .prepare(
        `INSERT INTO machines (id, name, host, token, added_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET name = excluded.name, host = excluded.host, token = excluded.token`,
      )
      .run(machine.id, machine.name, machine.host, machine.token, this.#now());
  }

  /** Its name on the tailnet changed. */
  move(id: string, host: string): void {
    this.#db.prepare("UPDATE machines SET host = ? WHERE id = ?").run(host, id);
  }

  remove(id: string): void {
    this.#db.prepare("DELETE FROM machines WHERE id = ?").run(id);
  }

  devices(): PairedDeviceRow[] {
    return this.#db.prepare(`SELECT ${DEVICE_COLUMNS} FROM paired_devices ORDER BY paired_at, id`).all() as unknown as PairedDeviceRow[];
  }

  /** Lets a device in. Pairing again replaces its old token. */
  pair(device: { readonly id: string; readonly name: string }, tokenHash: string): void {
    const at = this.#now();
    this.#db
      .prepare(
        `INSERT INTO paired_devices (id, name, token_hash, paired_at, last_seen_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET name = excluded.name, token_hash = excluded.token_hash, paired_at = excluded.paired_at`,
      )
      .run(device.id, device.name, tokenHash, at, at);
  }

  /** The device a token belongs to, noted as seen now. */
  deviceByToken(tokenHash: string): PairedDeviceRow | undefined {
    const device = this.#db.prepare(`SELECT ${DEVICE_COLUMNS} FROM paired_devices WHERE token_hash = ?`).get(tokenHash) as unknown as
      | PairedDeviceRow
      | undefined;
    if (device) this.#db.prepare("UPDATE paired_devices SET last_seen_at = ? WHERE id = ?").run(this.#now(), device.id);
    return device;
  }

  unpair(id: string): void {
    this.#db.prepare("DELETE FROM paired_devices WHERE id = ?").run(id);
  }
}
