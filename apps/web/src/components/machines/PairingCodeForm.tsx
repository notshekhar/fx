import { useState, type FormEvent } from "react";

import { machineActions, type Machine } from "../../loop/machines";
import { reportSettingsError } from "../settings/settingsErrors";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";

const CODE_LENGTH = 6;

/** The six digits a machine shows, typed here to pair with it. */
export function PairingCodeForm({ machine, onPaired }: { machine: Pick<Machine, "name" | "host">; onPaired: () => void }) {
  const [code, setCode] = useState("");
  const [adding, setAdding] = useState(false);
  const digits = code.replace(/\D/g, "");
  const add = async (event: FormEvent) => {
    event.preventDefault();
    setAdding(true);
    try {
      await machineActions.add(machine.host, digits);
      onPaired();
    } catch (cause) {
      setCode("");
      reportSettingsError(`Couldn't pair with ${machine.name}`, cause);
    } finally {
      setAdding(false);
    }
  };
  return (
    <form className="flex items-center gap-2" onSubmit={(event) => void add(event)}>
      <Input
        autoFocus
        aria-label={`Code from ${machine.name}`}
        className="w-32 font-mono"
        inputMode="numeric"
        placeholder="000 000"
        size="sm"
        value={code}
        onChange={(event) => setCode(event.currentTarget.value)}
      />
      <Button size="xs" type="submit" disabled={adding || digits.length !== CODE_LENGTH}>
        {adding ? <Spinner className="size-3" /> : null}
        Pair
      </Button>
    </form>
  );
}
