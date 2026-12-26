/** Whether the app opens by itself when the person logs in. */
import { app } from "electron";

export class LoginItem {
  /** Linux has no one place for it, and from source it would be Electron that opens. */
  readonly canChange = app.isPackaged && process.platform !== "linux";

  get isOn(): boolean {
    return this.canChange && app.getLoginItemSettings().openAtLogin;
  }

  set(isOn: boolean): void {
    if (this.canChange) app.setLoginItemSettings({ openAtLogin: isOn });
  }
}
