/**
 * Git, by shelling out.
 *
 * Third capability the shell provides and loop's RPC does not. Everything here
 * is read-only on purpose: the app shows you branches and what has changed,
 * and the agent is the thing that writes. A `git` that can commit and push
 * from the renderer is a much bigger decision than a status panel.
 *
 * `git` is spawned with argv arrays and never a shell string, so a branch
 * called `; rm -rf /` is a branch name rather than a command.
 */
export { MAX_CONCURRENT_GIT, withGitSlot, readGit } from "./git/run";
export { type GitRef, type GitRefs, listRefs, baseBranchFor } from "./git/refs";
export { type GitFileChange, type GitStatus, status } from "./git/status";
export { type GitDiffPreviewSource, type GitDiffPreview, diffPreview } from "./git/diffPreview";
export { init } from "./git/init";
