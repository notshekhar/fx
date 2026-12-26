/** One Setup.exe out of a packaged Windows app, made by Inno Setup (jrsoftware.org), which only runs on Windows. */
import { basename, join } from "node:path";

export interface WindowsInstaller {
  /** The .iss script. It is given Version, AppDir, OutDir and OutName. */
  readonly script: string;
  readonly version: string;
  /** What the packager made. */
  readonly appDir: string;
  readonly outDir: string;
  /** Without ".exe". */
  readonly name: string;
}

/** Returns the installer's path. */
export async function makeWindowsInstaller({ script, version, appDir, outDir, name }: WindowsInstaller): Promise<string> {
  const given = { Version: version, AppDir: appDir, OutDir: outDir, OutName: name };
  const code = await Bun.spawn(["iscc", "/Qp", ...Object.entries(given).map(([key, value]) => `/D${key}=${value}`), script], { stdout: "inherit", stderr: "inherit" }).exited;
  if (code !== 0) throw new Error(`Inno Setup could not make an installer of ${basename(script)} (${code})`);
  return join(outDir, `${name}.exe`);
}
