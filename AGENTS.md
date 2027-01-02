# AGENTS.md

Guidance for AI agents that work in this repository.

## What this is

`persuader-workbench` is the desktop app (Tauri 2, React, TypeScript) for agents that work on the computer of a user, and
for the projects on a persuader-server. The agents work inside of the app: the crates `persuader-adk` (the agent, on ADK-Rust),
`persuader-agent` and `persuader-runs` (workflows, the runner in the background) of
[UXMichael/persuader-server](https://github.com/UXMichael/persuader-server). The command line tool
[UXMichael/persuader](https://github.com/UXMichael/persuader) is a program of its own, which the app never builds, packs or
starts. Its repository is the submodule `core/`, for its crates and the config schema.

- **Never change files in `core/`.** What needs a change of the agent, its crates or the config schema is a
  change in the repository persuader first; afterwards the submodule moves to the new commit.
- The essential logic lives in Rust. Logic of the agents belongs to persuader-server (`crates/`), logic of the app to
  `desktop/src-tauri`; the frontend shows and operates it.
- Target platforms: Windows, macOS on Apple Silicon (no Intel) and Linux. Keep paths and shell handling
  cross-platform. The author develops on Windows with RustRover.

[docs/architecture.md](docs/architecture.md) shows how the parts work together: read it first, and keep it true when you change
what it describes.

## Layout

```
Cargo.toml            Cargo workspace with one member, desktop/src-tauri; `core` is excluded, because it is a
                      workspace of its own with its own Cargo.lock
pnpm-workspace.yaml   pnpm workspace of desktop and packages/*, one lockfile in the root
core/                 submodule UXMichael/persuader at a fixed commit. Used from it: crates/persuader-{boards,
                      config,extensions,models}, config/persuader.conf.schema.json, sources that tests compare
                      with, and THIRD-PARTY-NOTICES.md. Never its program
desktop/              the app, see desktop/README.md
  scripts/            bundle.mjs (`pnpm bundle`)
  src/                config.ts (schema, diff), validation.ts (Zod schema built from the JSON Schema, rules across
                      keys), fields.tsx (form generated from the schema), sections.ts (settings pages by topic), kinds.tsx (color and icon of
                      each kind of thing; those of the server are in packages/projects/src/kinds.tsx), App.tsx, api.ts (all calls
                      of the Rust side), agent.tsx (agent state), chat.ts (events -> conversation), ChatView.tsx,
                      markdown.tsx (untrusted Markdown), review.tsx (comments on changes), usage.tsx and
                      UsageView.tsx (tokens, costs), TerminalPanel.tsx, SidePanel.tsx (files, undo, chats),
                      tasks.tsx (parallel tasks, worktrees), Setup.tsx (creates a project's config),
                      ModelsView.tsx + library.tsx, KnowledgeView.tsx, TopicsView.tsx (areas synced with a server), TeamView.tsx, WorkspacesView.tsx,
                      workspaceFolders.tsx (the folders of a workspace besides its own),
                      serverProjects.tsx (which project on the server a workspace belongs to),
                      boards.ts (starts a team when its board has work) + BoardsView.tsx, ExtensionsView.tsx,
                      DashboardView.tsx (cards that lead to the user's work items and boards of the server, and to the workflows of agents),
                      ServerView.tsx (sign-in at a persuader-server; its portfolios, projects and teams are in packages/projects),
                      workflows.tsx (starts and shows runs of workflows of agents, which packages/projects draws),
                      settings.tsx (the app's own settings), i18n.ts + locales/, testing.ts (stand-in for tests)
  src-tauri/src/      agent.rs (the agent of each task, commands of the window), config.rs (config files), llm.rs
                      (providers and the models they offer), library.rs (`models.json`), settings.rs
                      (`gui.json`), worktrees.rs (commands), terminal.rs (a shell per task), review.rs (words the comments),
                      computer.rs (the runner in the background: runs that the user has started elsewhere for this computer),
                      notes.rs (the memory of the agents),
                      background.rs (hides the window while workflows run, icon in the notification area),
                      boards.rs, extensions.rs, usage.rs, servers.rs (sign-in and requests to persuader-servers),
                      workflows.rs (commands for runs of workflows, and what `persuader-runs` needs of the app), topics.rs (syncs knowledge with them)
packages/glut/        `@uxmichael/glut`: React components of the design system Glut with Storybook, also for other
                      applications, see packages/glut/README.md
packages/projects/    `@uxmichael/persuader-projects`: the pages of a persuader-server for portfolios, programmes,
                      projects, teams and boards (PM²), and workflows of agents (`workflows.ts` has the format and its checks). persuader-server uses the same package through its
                      submodule, so its interface must not depend on this app
                      mcp.rs (`--mcp <server>`: the same boards on stdin and stdout for Claude Desktop, without a window)
docs/architecture.md  how the client works: window and Rust side, chats, workflows, what is kept where
docs/claude-desktop.md
                      how users connect Claude Desktop; `desktop/src/ClaudeDesktop.tsx` has the short form
docs/gui-implementation-plan.md
                      plan and decisions of the app
```

## Commands

```sh
git submodule update --init         # once after cloning, and when core/ moved
pnpm install                        # in any package
cd desktop
pnpm typecheck && pnpm test         # frontend
pnpm build                          # type check and dist/, needed once before the next line
cargo test -p persuader-desktop     # Rust side
cargo clippy -p persuader-desktop --all-targets
pnpm tauri dev                      # run the app
pnpm bundle                         # installer
cd ../packages/glut
pnpm typecheck && pnpm test         # component library
pnpm storybook                      # all components; pnpm build-storybook for a static page
```

- On Linux the Rust side needs the packages of Tauri: `libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev
  libsoup-3.0-dev`.
- No CI builds or tests this repository. Run the checks for what you touched before you push.

## Architecture rules

- Neither the app nor anything it starts may need the command line tool persuader. Config files, models, boards and extensions are
  changed through its crates. The window speaks with an agent only through `persuader-agent` (ACP, in memory), never around it.
  What ACP lacks becomes an extension method `_persuader/...` in `persuader-adk`. The notes are files, so `notes.rs` needs no agent.
- Who does what: accounts, teams, roles, portfolios, projects, boards, workflows and documents (RAG) are kept and decided by the
  server; the app shows and changes them through its interface. Workspaces, models, MCP servers, extensions, AI Teams, notes and running
  agents are of this computer. `docs/architecture.md` of persuader-server has the whole list.
- persuader-server is reached only through its crate `persuader-client`. Its tokens never reach the window: requests go
  through `request_server`.
- The process and protocol of the agent (`persuader-agent`), and all that runs workflows (`persuader-runs`: engine, steps,
  tools for the project, Git worktrees, files of the runs) are crates of persuader-server, so that other programs can use
  them, too. Change them there. All its crates are Git dependencies at the same fixed commit.
- What the agent does stays in the shared config files and `models.json`. Only what the terminal has no use for
  goes into `gui.json` (`desktop/src-tauri/src/settings.rs`).
- Write config files only through `persuader_config::update_file`, which keeps the user's comments.

## Words

- A *workspace* is a folder on this computer in which agents work. The code, `gui.json` and persuader call it
  `project`; the texts of the app never do. A *project* is one on a persuader-server.
- An *AI Team* consists of agents and is defined in the config. A *team* consists of people on a persuader-server.

## Frontend rules

- The design system is Glut. Building blocks that are useful without persuader go into `packages/glut`, with
  stories and an export in `src/index.ts`; the app only composes them. Use the components, not `g-` classes.
  `packages/glut` must not depend on persuader or the app.
- Each kind of thing (project, board, workspace, AI Team, ...) has its own color and icon, from `kinds.tsx` only. Red,
  amber and green are for states and priorities (`tones.ts` in `packages/projects`). The shape of a button is its `purpose`, see `packages/glut/README.md`.
- Controls have two heights: 40 px (`--control-md`) and 32 px (`--control-sm`). Only a `Button` can be larger
  (`size="lg"` or `"xl"`). Use tokens, no fixed values.
- Texts are never in the code, but in `desktop/src/locales/en/` and `de/`. English texts that come from persuader
  have their translation in `locales/de/sources/`; `src/i18n.test.tsx` fails when one is missing, for example
  after `core/` moved.
- The skill `modern-web-guidance` (`.claude/skills/`, by Google Chrome) helps with HTML, CSS and browser APIs. Glut and
  the rules here come first: what it suggests becomes part of a Glut component with its tokens, without new
  dependencies or polyfills, and within the CSP. The pages run in WebView2, WKWebView and WebKitGTK, so
  use what is not "Baseline Widely available" only with a fallback. Never edit its files; `npx skills update -p` updates
  them. `.mwgrc` keeps its telemetry off, which would send the search words to Google.
- Models are only chosen from the library (`LibraryModelInput`, `ModelPicker` in `src/library.tsx`), never typed. A
  config key that names a model belongs into `modelUse` in `src/fields.tsx`.
- New config options appear by themselves on the page "Other"; `src/sections.ts` puts them on a better one. Rules
  across keys that persuader checks at startup go into `rules` in `src/validation.ts`.

## Safety rules

- The agent decides what needs approval, the app only shows the question. No answer, a closed window or a lost
  connection means "rejected".
- A form of an agent (`FormQuestion` in `packages/projects`) is written by a model: all its texts are plain text with invisible
  characters written out (`visible`). A new part needs no link, picture, button or covered field. An answer never allows a tool call.
- Opening a folder runs nothing: a project config can name programs. The agent starts only when the user asks.
- Model output is untrusted: no raw HTML, no images, links only in the browser. Do not loosen the CSP.
- Removing a worktree (`worktrees.rs` of `persuader-runs`) must never lose uncommitted work without the user's confirmation: it
  needs the token of the state the user has seen.
- A workflow comes from others: it starts only by a click of the user, its MCP servers only after the user has allowed exactly
  their definition (`check_allowed` in `persuader-runs`), and nothing answers the questions of its agents but the user.
- A model that proposes a workflow (`DraftView.tsx`) gets no tools. Nothing is created before the user takes the proposal over, which
  shows the new agents and what they may do.
- A window that closes while a workflow runs is only hidden. There must always be a way back to it, so on Linux, where
  the icon may be missing, it is minimized instead.
- An agent of a workflow reaches boards, work items and milestones only through `tools.rs` of `persuader-runs`: an MCP server on
  127.0.0.1 for one step, with a token of its own, so persuader asks before each call. The token of the server never goes
  there. It has no tool to delete, and "Done" and "reached" stay with the user.
- `persuader-desktop --mcp <server>` has the tools of `tools.rs` for all projects of the user. The other program
  asks before each call; the token stays in this one. Nothing but the protocol goes to its stdout.
- Attachments can be long: agents get them in pieces, pictures made smaller. Never put the whole of one into a prompt.
- What a run has done is kept as records in the format of `persuader-workflows` (persuader-server), never in that of adk-graph.
- Documents go to a persuader-server only by a click of the user that names them (`TopicsView.tsx`).
- Only the user moves a work item to Done.
- `models.json` and config files never hold an API key, only the name of its environment variable. Never commit
  secrets.

## Conventions

- Rust: edition 2024, `anyhow::Result` with `.context(...)`, no `unwrap()` outside tests. Tests live next to the
  code, use `tempfile` for files and Git, and no network. Add a test for every behavior change.
- Frontend tests: Vitest and Testing Library with a mocked `api.ts`.
- Comments and docs are in English. Format only the files you touched.
- Commits: Conventional Commits (`<type>: <description>`), imperative, at most 72 characters.
- Semantic Versioning. The version of the app is in `desktop/src-tauri/Cargo.toml` and `desktop/package.json`,
  keep both equal (and `Cargo.lock`). The packages in `packages/` have their own.
