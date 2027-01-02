# How the client works

For agents and people who change this repository. [AGENTS.md](../AGENTS.md) has the folders and the rules; this page
shows how the parts work together. Read the part you change, then the comment at the top of its files. Which program
has which task, and how the server works, is in
[docs/architecture.md](https://github.com/UXMichael/persuader-server/blob/main/docs/architecture.md) and
[docs/server.md](https://github.com/UXMichael/persuader-server/blob/main/docs/server.md) of persuader-server.

## In short

- A desktop app (Tauri 2): a window with a React frontend (`desktop/src`) and a Rust side (`desktop/src-tauri/src`),
  in one program.
- Agents and workflows run **inside of this program**. Their code is in crates of persuader-server; the app only
  starts them, shows what they do and asks the user.
- What several people share is on a persuader-server. Everything else is in files of this computer, which the command
  line tool persuader reads, too.
- The Rust side holds the secrets and does the work, the window shows it. The window never gets a token.

```
window (React)                 Rust side                         crates of persuader-server and core/
--------------                 ---------                         ------------------------------------
App.tsx, *View.tsx
  api.ts -- invoke ----------> commands in main.rs
   agent.tsx, chat.ts <-events-  agent.rs ----------------------> persuader-agent --ACP in memory--> persuader-adk
   workflows.tsx <----news-----  workflows.rs, computer.rs -----> persuader-runs --> an agent per step
   packages/projects ---------->  servers.rs --------------------> persuader-client --HTTPS, WebSocket--> server
   settings, models, boards --->  settings.rs, library.rs, ... --> persuader-config, -models, -boards, -extensions
```

## Window and Rust side

- `desktop/src/api.ts` has **all** calls of the Rust side and their types; nothing else imports `invoke`. Each call is
  a `#[tauri::command]` that is listed in `generate_handler!` in `main.rs`.
- What goes on for longer (an agent, a terminal, runs, the live connection) gets a `Channel`, on which the Rust side
  sends its news.
- `App.tsx` holds the open tasks and decides which page is shown. Settings of the app come from `useSettings`, each
  change goes through `change_settings` and returns all of them.
- Tests of the frontend mock `api.ts`; `testing.ts` stands in for the settings.

## A chat

1. A *task* is a chat in a workspace, or in a Git worktree of it (`tasks.tsx`, `worktrees.rs`). Each has an agent of
   its own.
2. `start_agent` builds the `Options` of `persuader-adk` and starts it in this program. `persuader-agent` is the
   client: it speaks ACP with it over a stream in memory, as with a program of its own. What ACP lacks are methods
   `_persuader/...`.
3. The agent reads config files, models, notes, documents, MCP servers and allowed extensions itself, from the files
   below.
4. Its updates come as `AgentEvent`s. `chat.ts` turns them into the conversation, `ChatView.tsx` shows it.
5. Before a tool does something that the rules (`approvals`) do not allow, the agent asks. `answer_permission` brings
   the answer back. No answer means no.
6. An agent that needs to know something can ask with a form (tool `ask_user`): texts, key figures, a bar chart, fields and
   choices. `FormQuestion` of `packages/projects` shows it, `fill_form` and `fill_run` bring the answers back. `persuader-adk`
   has checked the form, and checks the answers. They are information and never allow a tool call.

## Workflows

They are drawn and kept on the server, and the pages for them are in `packages/projects`. `WORKFLOW_TOOL` in
`workflows.tsx` is what this app adds: starting, stopping, approving and answering. The runs themselves are in
`persuader-runs`; `workflows.rs` only says what they need of the app (`Surroundings`).
A trial run (`try_workflow`) goes through a drawing with the answers of the user instead of agents. It starts nothing and
keeps nothing, and it works with drawings that are not saved.
The assistant (`draft_workflow`) lets a model of the user propose a drawing from a wish in words. The workflows it reads come
from others, so the model gets no tools, and its proposal never has MCP servers. `DraftView.tsx` shows the proposal with the
new agents and what they may do; only when the user takes it over are the agents created, and the drawing waits to be saved.

`computer.rs` is the runner in the background: it asks each server on which the user is signed in for runs that they
have started for this computer. So the app goes on when its window closes (`background.rs`).

## Pages of the server

`packages/projects` has the pages for portfolios, projects, teams, boards, documents and workflows. The web interface
of persuader-server shows the same package. It knows neither this app nor Tauri; an application gives it a
`ProjectsContext`:

- `api`, made by `createApi` from a function that sends a request. Here that is `request_server`, in the browser
  `fetch`.
- `live`, which tells of the changes of others.
- `navigate`, `openLink`, and parts of its own, such as `projectExtra` and `workflows`.

`ServerView.tsx` puts that together and adds the sign-in. `DashboardView.tsx` uses parts of the same package.

## What is kept where

| What | Where | Code |
|---|---|---|
| Settings of agents: models, rules, MCP servers, AI Teams, profiles | `.persuader.conf.json` in the config folder of the user and in a workspace | `config.rs`, `persuader-config` |
| Sources of models and prices | `models.json` beside that of the user, without keys | `library.rs`, `persuader-library` |
| Look of the app, workspaces and what they belong to | `gui.json` beside it | `settings.rs` |
| Memory of the agents (notes) | Markdown files of the user and in `.persuader/memory/` of a workspace | `notes.rs`, `memory.rs` of `persuader-adk` |
| Chats, usage, runs, local boards, worktrees, choices about extensions | `~/.persuader/` | the crates that write them |
| Servers of the user | `~/.persuader/servers.json`, tokens in the keychain | `servers.rs`, `persuader-client` |
| Portfolios, projects, teams, boards, workflows, topics | the server | `packages/projects`, `topics.rs` |

There are two kinds of boards: those on the server, for people and workflows, and local ones in files, which an AI
Team works off (`boards.ts`, `BoardsView.tsx`). Do not mix them up.

## Packages

| Package | What it is | May depend on |
|---|---|---|
| `packages/glut` | the design system as components, with Storybook | nothing of persuader |
| `packages/projects` | the pages of a server | `glut` |
| `desktop` | the app | both |

`core/` is the repository persuader as a submodule, for its crates and the config schema. The crates of
persuader-server are Git dependencies, all at the same commit, in `desktop/src-tauri/Cargo.toml`.

## Where to change what

| You want to | Begin at | Do not forget |
|---|---|---|
| change what an agent does | `crates/persuader-adk` of persuader-server | then move the pinned commit here |
| change how a chat looks | `chat.ts`, `ChatView.tsx` | what a model writes is untrusted |
| add a call of the Rust side | the module of the area, `generate_handler!`, `api.ts` | a test on both sides |
| add a setting of the app | `Settings` and `Request` in `settings.rs`, `api.ts`, `DEFAULTS` in `settings.tsx` | `testing.ts` |
| add a setting of the agents | the config schema in the repository persuader | it appears here by itself once `core/` moves; `sections.ts` |
| change a page of projects or boards | `packages/projects` | the browser shows it, too; servers and clients of other versions |
| add a component | `packages/glut`, with a story | its texts through `labels.ts` |
| change a text | `locales/en` **and** `locales/de` | |
