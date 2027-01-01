# persuader workbench

The desktop app for [persuader](https://github.com/UXMichael/persuader), the AI pair programmer: chat with
a coding agent about your project, look at its changes, decide what it may do, and run several tasks or
whole teams of agents at the same time. For Windows, macOS (Apple Silicon) and Linux.

This repository holds the graphical app and its component library. The agents work inside of the app, on
[ADK-Rust](https://crates.io/crates/adk-agent): their code is in the crates of
[persuader-server](https://github.com/UXMichael/persuader-server), which its runner uses, too. Nothing else has to be
installed. The command line tool [persuader](https://github.com/UXMichael/persuader) is a program of its own; it shares
the config files, models, chats and notes with the app, if you use both.

> Status: in development, version 0.18.0. There are no release downloads yet; [build the app](#build-it-yourself)
> yourself. The packages for macOS and Linux are little tested.

## What it does

- **Chat** with streamed answers, chat modes, slash commands, steps of longer tasks, and the tokens and costs
  of each answer.
- **Changes** as diffs in the chat. Comment on single lines, and undo the agent's last change.
- **Approvals**: the app asks before the agent edits files, runs commands or calls external tools. The rules
  are set for each tool.
- **Forms**: an agent that needs several answers asks with fields, choices and figures instead of in a text.
- **Several tasks at the same time**, each with its own agent and terminal, on request in a Git worktree of its own.
- **Teams and Kanban boards**: a team lead coordinates several agents, which work off the items of a board.
- **Workflows of agents**: draw freely which agent works when, with parallel branches, decisions, loops and approvals.
  The workflows of a project are on a persuader-server for everybody in it; they run on your computer, under your
  rules, or on a runner beside the server, which also asks you.
  Agents can also plan the project: create boards, milestones and stories on the server, after asking you.
- **Claude Desktop**: [connect it](docs/claude-desktop.md) and it works on the items that you assign to "Claude" on the boards.
- **Workspaces**: all known folders with their boards, and a guided setup for new ones. A workspace can take in more
  folders, such as your own libraries, in which its agents work, too. A workspace can belong to a
  project on a persuader-server.
- **Portfolios, projects and teams**: sign in at a [persuader-server](https://github.com/UXMichael/persuader-server) and manage portfolios,
  programmes, projects and boards for everybody, with the roles, phases and documents of PM².
- **Dashboard**: cards that lead to your work items on the server ("ToDo"), the boards of your teams ("My Team"), the
  portfolios and projects, and to the overview of all workflows of agents, which start and stop there.
- **Models**: provider profiles, own models and prices, favorites, and the model of each chat.
- **Settings** for everything persuader can do, sorted by topic and checked before they are saved. Comments
  in your config files stay.
- **Knowledge, extensions, usage**: the memory of the agents, documents of a persuader-server, packages from the catalog, a folder, Git or a server,
  and tokens and costs by day, model and workspace.
- English and German, light and dark.

[desktop/README.md](desktop/README.md) describes the pages in detail. What the agent can do and how it is
configured is in [persuader's user guide](https://github.com/UXMichael/persuader/blob/main/docs/user-guide/README.md).

## Build it yourself

You need Git, [Rust](https://rustup.rs) 1.89 or newer, [Node.js](https://nodejs.org) 22 or newer,
[pnpm](https://pnpm.io) and the [system packages of Tauri](https://tauri.app/start/prerequisites/).

```sh
git clone --recurse-submodules https://github.com/UXMichael/persuader-workbench.git
cd persuader-workbench/desktop
pnpm install
pnpm bundle        # installer, in target/release/bundle/
```

If you cloned without `--recurse-submodules`, run `git submodule update --init` once.

| System  | Result of `pnpm bundle`                                                |
|---------|------------------------------------------------------------------------|
| Windows | `nsis/*-setup.exe`, installs for the current user without admin rights |
| macOS   | `dmg/*.dmg`, Apple Silicon only                                        |
| Linux   | `deb/*.deb` and `appimage/*.AppImage`                                  |

The installers are not signed, so Windows and macOS may warn about them.

To work on the app, run `pnpm tauri dev` instead; see [DEVELOP.md](DEVELOP.md).

## First steps

1. Set the API key of your provider as an environment variable, for example `ANTHROPIC_API_KEY`, or use a
   local server such as LM Studio, Ollama or Lemonade.
2. Start the app and choose **Open workspace**. **Set up workspace** creates the config of the folder in a few steps.
3. Choose **New task** and describe what the agent should do.

## How it fits together

```
 desktop/src            React app, built from the components in packages/glut
      | Tauri commands
 desktop/src-tauri      Rust side: windows, config files, worktrees, terminals, boards, the runner in the background
      |                       \
      | ACP, in memory          crates of persuader: config, models, boards, extensions
      v
 persuader-adk          the agents, in the same process; persuader-runs works off workflows with them
```

The folder `core/` is a Git submodule: the repository persuader at one fixed commit. The app takes crates and the config
schema from there, but does not build or start the command line tool. Nothing in it is changed
here; [DEVELOP.md](DEVELOP.md#update-the-core) shows how to move to a newer version.

App and command line share their config files, model library, chats and boards. Only what the terminal has no use
for, such as the appearance, is in the app's own file `gui.json`.

## Repository layout

```
desktop/           the app: React in src/, Rust (Tauri) in src-tauri/
packages/glut/     @uxmichael/glut, the component library with Storybook, also for other applications
packages/projects/ @uxmichael/persuader-projects, the pages of a persuader-server (PM², workflows), also used by the server itself
core/              submodule: persuader, for its crates and its config schema
docs/              plan and decisions of the app
```

## Versions

App and component library follow [Semantic Versioning](https://semver.org), each with a version of its own. The
agent has its own version, too; the app shows it next to the running agent.

## License

Copyright 2026 UXMichael. Licensed under the [Apache License, Version 2.0](LICENSE). The app contains
crates of persuader, whose adapted code of other projects is listed in
[its third-party notices](https://github.com/UXMichael/persuader/blob/main/THIRD-PARTY-NOTICES.md).
