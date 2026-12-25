/** Tells oren's story, or opens oren without it: nobody may be left with a see-through window and no way in. */
import { loopOnboarding } from "../loop/transport/desktopBridge";

import("./story")
  .then(({ start }) => start())
  .catch((error: unknown) => {
    console.error("oren's story cannot be told here.", error);
    return loopOnboarding()?.skip();
  });
