/** Loads a Node-API addon (native/*.mm, compiled by build.ts) by its path, outside the bundler's reach. */
export function loadAddon<T>(path: string): T {
  const module = { exports: {} as T };
  process.dlopen(module, path);
  return module.exports;
}
