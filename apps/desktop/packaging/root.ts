import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

/** apps/desktop */
export const desktopRoot = dirname(dirname(fileURLToPath(import.meta.url)));
