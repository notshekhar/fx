import { isInsideWorkTree, runGit } from "./run";

/**
 * `git init` — the one write this module allows.
 *
 * Everything else here is read-only because the agent is the thing that
 * writes, but "Initialize Git" is a different kind of action: it creates a
 * repository in a folder the user picked, touches nothing that already exists,
 * and there is no agent involved to do it for them. Refusing it left the
 * button in the UI failing with `vcs.init is not supported`.
 *
 * Errors are RAISED rather than swallowed into a null like the readers above:
 * a status that cannot be read is fairly reported as "not a repo", but an init
 * that silently did nothing would leave the button looking broken again.
 */
export async function init(cwd: string): Promise<void> {
    // Already a repo — including a parent being one, which is what `git init` in
    // a subdirectory would silently turn into a confusing nested repository.
    if (await isInsideWorkTree(cwd)) return;
    try {
        await runGit(cwd, ["init"]);
    } catch (error) {
        // git writes the useful part to stderr ("permission denied", "not a
        // directory"); the exec error's own message is just the exit code.
        const stderr = (error as { stderr?: string }).stderr?.trim();
        throw new Error(stderr || `git init failed in ${cwd}`);
    }
}
