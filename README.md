<p align="center"><img src="branding/icon-512.png" width="128" alt="oren"></p>

# oren

A desktop app for Claude Code, Codex and any ACP agent.

oren brings no model and no tools of its own. Each agent brings its own tools,
login and models; oren gives them one window, keeps their threads, and shows
what they did and what it cost.

## Install

**macOS and Linux**

```
curl -fsSL https://raw.githubusercontent.com/notshekhar/oren/main/install.sh | bash
```

- macOS: installs `oren.app` into `/Applications` (or `~/Applications` when that
  isn't writable). Open it from Spotlight.
- Linux: installs into `~/.local/share/oren`, adds oren to your application menu,
  and links an `oren-desktop` command into `~/.local/bin`.

Pin a version or remove it:

```
curl -fsSL https://raw.githubusercontent.com/notshekhar/oren/main/install.sh | bash -s -- --version vX.Y.Z
curl -fsSL https://raw.githubusercontent.com/notshekhar/oren/main/install.sh | bash -s -- --uninstall
```

Builds: `darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-arm64`. The app is
not notarized; the installer clears macOS's quarantine flag so it opens.

Claude Code and Codex come inside the app. You don't need Node or either CLI
installed — sign in from **Settings → Agents**.

## What it does

- **Any ACP agent.** Claude Code and Codex are built in. Add more from the
  [ACP registry](https://agentclientprotocol.com) in Settings → Agents;
  oren downloads them into `~/.oren/agents` and checks their checksums.
- **Sign in, update, switch off.** Settings → Agents shows each agent's
  version, whether an update is out, and whether you're signed in.
- **Everything the agent sends:** streaming replies, thinking, tool calls and
  diffs, plans and todos, modes (including Codex's plan mode), models and
  thinking levels, slash commands, and `/compact`.
- **Questions and permissions.** When an agent asks you something (Claude's
  AskUserQuestion, Codex's questions) or wants permission, oren shows a card
  with every option the agent sent. Prompts survive a window reload.
- **Notifications.** oren tells you when an agent asks something or finishes
  while you're in another app, and the sidebar marks threads that are waiting
  on you or finished unseen.
- **Background shells** the agent starts show in the footer, the title bar
  and the sidebar.
- **Usage.** Settings → Usage shows plan limits and what each agent cost.
- **Queue messages** while a turn runs; `⌘↵` on an empty input stops the turn
  and sends the queue as one message.
- **Paste or drop files** anywhere in the window: images go in inline, other
  files and folders as paths.
- **oren's own MCP server**, given to every agent. Through it an agent can:
  - draw live UI in its reply — charts, tables, stat tiles, forms — that
    appears while it streams;
  - make artifacts (pages, documents, diagrams, code) that preview in the
    chat and open beside it; every thread in a folder shares them;
  - start subthreads on any model and effort of its own agent, which report
    back when they finish (and can message their parent on the way);
  - read and change oren's settings.
- **API collections**, kept as files in your project, in the right panel.
  Send HTTP, GraphQL, SSE, WebSocket, Socket.IO and UDP requests, script and
  test them, run a folder, or serve it as a mock. Agents can add and change
  requests, environments and variables too.
- **Your MCP servers.** Add stdio, HTTP or SSE servers in Settings → MCP
  servers; every agent gets the ones switched on.
- **Your other machines.** Work on another computer's projects with its
  agents, from this one. Turn on Tailscale in Settings → Machines on both
  (it's built in; nothing to install), share one, and type its code on the
  other. Then pick the machine at the top of the sidebar and all of oren is
  that machine: its chats, terminals, usage, databases and settings. Move a
  chat between machines from its right-click menu. Files you drop are copied
  to it, and chats you opened stay readable while it is off.
- **Branch from any message**, pin threads to the top (right-click), and see
  subthreads and branches nested under their parent in the sidebar.

### Keys

| Keys              | Does                                         |
| ----------------- | -------------------------------------------- |
| `⌘L`              | back to the input                            |
| `⌘↵` (empty input)| stop the turn and send the queued messages   |
| `⌘=` `⌘-` `⌘0`    | zoom the conversation, not the interface     |
| `⌥⌘B` `⇧⌘B`       | show the right panel; make it full width     |
| `⌥⌘→` `⌥⌘←` `⌥⌘W` | next, previous and close panel tab           |
| `⇧⌘A` `⇧⌘D` `⇧⌘E` | API, Database, Files                         |
| `⌥⌘A` `⌥⌘J` `⌥⌘P` | Artifacts, Script Sandbox, Device            |
| `⌘J` `⌘D` `⇧⌘J`   | Terminal, Diff, Browser                      |
| `⌘,`              | settings                                     |

Change any of them in Settings → Keybindings.

The input has a code editor's keys: `⌘↑` `⌘↓` go to the start and end, `⌥↑`
`⌥↓` move a line and `⇧⌥↑` `⇧⌥↓` copy it, `⇧⌘K` deletes it, `⌘L` selects it,
`Tab` and `⇧Tab` indent, `⌃J` joins the next line, and `⌘C` or `⌘X` with nothing
selected takes the whole line.

## Your data

Everything oren keeps lives in `~/.oren`:

| Path               | What                                     |
| ------------------ | ---------------------------------------- |
| `~/.oren/oren.db`      | threads, messages, settings and costs    |
| `~/.oren/agents/`    | agents added from the ACP registry       |
| `~/.oren/machines/`  | copies of threads run on other machines  |
| `~/.oren/received/`  | files dropped here from other machines   |
| `~/.oren/tailnet/`   | this machine's Tailscale sign-in         |

Uninstalling leaves `~/.oren` alone. Set `OREN_HOME` to use another folder.

## Develop

Needs [Bun](https://bun.sh) 1.4.5 or newer, and [Go](https://go.dev/dl) for the built-in Tailscale.

```
bun install
bun run dev          # build and open the app from source
bun run test         # typecheck + every test
bun run package      # package for this machine → apps/desktop/release/
```

`bun run test` is the real typecheck — the bundlers only transpile. Don't run
a bare `bun test` at the root: the web app's tests are vitest-only and hang
under it.

| Folder                | What                                                   |
| --------------------- | ------------------------------------------------------ |
| `apps/desktop`        | Electron main process: the agents, ACP, the database   |
| `apps/web`            | the window's UI                                        |
| `packages/transcript` | how a thread's messages are stored and replayed        |
| `branding`            | the icon                                               |

The first launch tells the story of the planet oren is named after. Settings →
General → The story of Oren plays it again, in a development build only.

### Packaging any platform from any machine

oren has no native add-ons, so every target builds anywhere with Bun:

```
cd apps/desktop
bun package.ts linux-x64     # or darwin-arm64, darwin-x64, linux-arm64
```

The agents' own programs are not in the app: oren downloads Claude's and Codex's
the first time each one starts, and the packager downloads the target's
Electron.

### Releasing

```
bun run bump patch                      # or minor, major, x.y.z
git commit -am "Release vX.Y.Z: …"
git tag vX.Y.Z && git push origin main vX.Y.Z
```

The tag runs `.github/workflows/release.yml`: typecheck and tests, the four
builds (each checked to hold the target's binaries, not the build machine's),
then a GitHub release with checksums that `install.sh` verifies.

## Credits

The planet and the sky of the first launch are made from NASA's
[Blue Marble](https://visibleearth.nasa.gov/collection/1484/blue-marble) and
[Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851).
