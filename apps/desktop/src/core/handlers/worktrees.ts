/**
 * Worktrees, branches and PR checkouts: the renderer's `vcs.createWorktree`,
 * `vcs.removeWorktree`, `vcs.createRef`, `vcs.switchRef`, `vcs.pull` and
 * `git.*PullRequest*`, the diff panel's Commits source, plus Settings →
 * Worktrees.
 *
 * Answered by core rather than the workspace host because they need oren's
 * settings (where worktrees go, the branch prefix) and its threads (which
 * worktrees are done with). Each is one or two git commands, run async.
 */
import { commitPatch, listCommits } from "../../workspace/commits.js";
import { preparePullRequestThread, resolvePullRequest } from "../../workspace/pullRequestThreads.js";
import { createRef, createWorktree, pull, removeWorktree, switchRef } from "../../workspace/worktrees.js";
import { cleanupCandidates, removeCandidates } from "../worktreeThreads.js";
import { saveWorktreeSettings, worktreeSettings } from "../worktreeSettings.js";
import { optionalString, requireString, type CoreDeps, type HandlerTable, type Params } from "./table.js";

function settingsChanges(params: Params) {
  return {
    ...(typeof params["root"] === "string" ? { root: params["root"] } : {}),
    ...(typeof params["branchPrefix"] === "string" ? { branchPrefix: params["branchPrefix"] } : {}),
    ...(typeof params["deleteOnArchive"] === "boolean" ? { deleteOnArchive: params["deleteOnArchive"] } : {}),
  };
}

export function worktreeHandlers(deps: CoreDeps): HandlerTable {
  const settings = () => worktreeSettings(deps.store.settings, deps.worktreesRoot);
  return {
    "worktree.settings": () => settings(),
    "worktree.setSettings": (params) => {
      saveWorktreeSettings(deps.store.settings, settingsChanges(params));
      return settings();
    },
    "worktree.create": async (params) => {
      const newRefName = optionalString(params, "newRefName");
      const baseRefName = optionalString(params, "baseRefName");
      const worktree = await createWorktree({
        cwd: requireString(params, "cwd"),
        refName: requireString(params, "refName"),
        ...(newRefName ? { newRefName } : {}),
        ...(baseRefName ? { baseRefName } : {}),
        path: optionalString(params, "path") ?? null,
        root: settings().root,
      });
      return { worktree };
    },
    "worktree.remove": async (params) => {
      await removeWorktree({ cwd: requireString(params, "cwd"), path: requireString(params, "path"), force: params["force"] === true });
      return { ok: true };
    },
    /** Settings → Worktrees lists these, and "Delete now" removes them. */
    "worktree.cleanupCandidates": () => cleanupCandidates(deps.store),
    "worktree.cleanup": async (params) => {
      const wanted = Array.isArray(params["paths"]) ? new Set(params["paths"]) : undefined;
      const candidates = (await cleanupCandidates(deps.store)).filter((candidate) => !wanted || wanted.has(candidate.path));
      return removeCandidates(deps.store, candidates, params["force"] === true);
    },
    "git.createRef": (params) => createRef(requireString(params, "cwd"), requireString(params, "refName"), params["switchRef"] === true),
    "git.switchRef": (params) => switchRef(requireString(params, "cwd"), requireString(params, "refName")),
    "git.pull": (params) => pull(requireString(params, "cwd")),
    "git.commits": (params) => listCommits(requireString(params, "cwd")),
    "git.commitPatch": async (params) => ({
      diff: await commitPatch(requireString(params, "cwd"), requireString(params, "sha"), { ignoreWhitespace: params["ignoreWhitespace"] === true }),
    }),
    "pr.resolve": async (params) => ({
      pullRequest: await resolvePullRequest(requireString(params, "cwd"), requireString(params, "reference")),
    }),
    "pr.prepareThread": (params) =>
      preparePullRequestThread({
        cwd: requireString(params, "cwd"),
        reference: requireString(params, "reference"),
        mode: params["mode"] === "worktree" ? "worktree" : "local",
        root: settings().root,
      }),
  };
}
