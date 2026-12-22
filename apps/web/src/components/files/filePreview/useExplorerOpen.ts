import * as Schema from "effect/Schema";
import { useState } from "react";
import { getLocalStorageItem, setLocalStorageItem } from "~/hooks/useLocalStorage";

const FILE_EXPLORER_STORAGE_KEY = "loop.fileExplorerOpen";

function initialExplorerOpen(): boolean {
  try {
    return getLocalStorageItem(FILE_EXPLORER_STORAGE_KEY, Schema.Boolean) ?? true;
  } catch (error) {
    console.error(error);
    return true;
  }
}

/** Whether the file explorer is open, remembered between files and threads. */
export function useExplorerOpen() {
  const [explorerOpen, setExplorerOpen] = useState(initialExplorerOpen);

  const toggleExplorer = () => {
    setExplorerOpen((current) => {
      const next = !current;
      try {
        setLocalStorageItem(FILE_EXPLORER_STORAGE_KEY, next, Schema.Boolean);
      } catch (error) {
        console.error(error);
      }
      return next;
    });
  };
  return { explorerOpen, toggleExplorer };
}
