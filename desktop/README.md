# persuader desktop

Desktop app for persuader (Tauri 2, React, TypeScript, Vite). It chats with agents, which
work inside of the app on ADK-Rust (crate `persuader-adk` of persuader-server), and manages the config files. What is
missing is in [the plan](../docs/gui-implementation-plan.md).

- Edits the user config and, with a project open, the configs of the project folder and its Git
  root. Each setting shows where its value comes from and what overrides it.
- The settings are spread over pages by topic; the search covers all of them. Models are
  chosen from the library on the page "Models" and never typed, everywhere in the app. A model that a config
  already names but the library does not have stays and is marked; if another source has a model of the same
  name, a button puts that in its place. In the chat, `/model` with a name is refused for the same reason.
- Writes only the values you changed; comments and layout of the file stay.
- The form is generated from `core/config/persuader.conf.schema.json`, so new options appear by themselves
  (on the page "Other" until `src/sections.ts` puts them on another one).
- Mistakes are shown at their field; the bar at the bottom and the pages lead to them, and "Save"
  goes to the first new one instead of writing the file. The checks (`src/validation.ts`, Zod) come
  from the same schema, plus rules across keys that persuader checks when it starts. Mistakes that
  were already in the file do not keep you from saving something else.
- "Overridden by PERSUADER_..." refers to the environment of the app, which can differ from that of
  your terminal.

- Recognizes a project by the `.persuader.conf.json` in the opened folder or its Git root. A Git
  repository without one can be set up in a few steps (`src/Setup.tsx`); the file is written with the
  last one and holds only the values you chose. Skipping is remembered per folder, "Set up workspace"
  in the header brings the form back.

- Works on several tasks at the same time (`src/tasks.tsx`). The list on the left shows the open projects
  with their tasks and what each one is doing; a task has an agent and a chat of its own and goes on
  while another one is in front. "New task" asks what the agent should do, sends that to it and creates the task
  - in a Git worktree of its own: a second copy of the project on the new branch `persuader/<name>`, so
    that tasks do not get in each other's way. It starts from the last commit. The worktrees are in
    `~/.persuader/worktrees/` (`PERSUADER_STATE_DIR`) and appear again after a restart of the app.
  - or in the project folder, together with the other tasks there.

  The description of a task with a worktree is kept with its branch. As long as its chat is empty, the task
  shows it with the button "Start implementation", which sends it to the agent, for example after a restart of
  the app.

- Offers the agent profiles of the config next to the mode and the model. The choice holds for the chat of
  one task and can bring another mode and model. The page "Agent profiles" of the settings edits them.

- The page "AI Teams" draws the team of agents of the config (`src/TeamView.tsx`, `TeamChart` of the component library): who
  leads it, and the prompt, model, MCP tools and knowledge areas of each agent. Choosing an agent
  shows all of it; "Edit" opens it in the settings. The members work one after the other, when the lead asks them.

- The page "Workspaces" (`src/WorkspacesView.tsx`, `SummaryCard` of the component library) lists the folders the app
  knows, with their boards. It adds, opens and closes them. Removing one only takes it off the list. AI Teams work on
  the boards of all open workspaces. The bar below the navigation (`ContextBar`) belongs to the workspace in front.
- A workspace can have more folders than its own, such as libraries or a design system (`src/workspaceFolders.tsx`,
  key `workspaceFolders` in `gui.json`). `start_agent` reads them from the settings and passes them on as
  `additionalDirectories` of ACP; a running agent has to start again for a change. Config, notes, skills and the
  terminal belong to the workspace's own folder. The others have no worktrees: tasks and boards that work in one share
  them, and steps of a workflow that change files then work one after another.
- A workspace can belong to one project on a persuader-server (`src/serverProjects.tsx`): assign it on the page
  "Workspaces" or on the page of the project, which lists its workspaces on this computer. `gui.json` keeps that by
  path (`workspaceProjects`), so it only counts on this computer. In the same way it can be assigned to several boards of
  that project, on its entry in "Workspaces" or on the page of the board, and a board can have several workspaces, such as
  an API and its frontend (`workspaceBoards`). A workspace that leaves the project leaves its boards, too. In the code, in `gui.json` and in persuader's config
  a workspace is called `project`.

- The page "Boards" (`src/BoardsView.tsx`, `KanbanBoard`, `Drawer` and `CommentList` of the component
  library) shows the [Kanban boards](https://github.com/UXMichael/persuader#kanban-boards) of the open projects. Cards move by dragging or
  with Alt and an arrow key. Every board has a task in the list of tasks: the chat with its team, where you answer
  questions about tool calls, stop the team at once and merge its worktree. As long as the app is open,
  `src/boards.ts` starts the agent of a board when there is something to do and sends it `/board next` for each item.
  Stopping the agent pauses the board. Every board belongs to a project; its settings give it to another one,
  where the team starts only when the user says so.

- "Merge into <branch>" takes the commits of a worktree over into the branch of the project folder. It
  needs both sides committed, and takes a merge with conflicts back.

- "Delete task", also the bin in the list of tasks, deletes the worktree after a question that names the files with uncommitted changes, the
  commits without a branch and the ignored files. If anything changes after the question, nothing is
  deleted. A branch with commits that are not merged stays.

- Starts the agent of a task on request, inside of the app. It reads, searches and edits files, runs commands, reads web
  pages and uses MCP servers, all by your rules about approvals. Beyond that the command line tool can search documents by meaning
  on the computer, work with language servers, skills and slash commands, plan as an architect, commit by itself and use the
  Claude Code CLI as a model; these agents cannot. Hooks of extensions do not run either: you are asked about the tools that they would
  check before a call. Nothing replaces hooks that check results; the page "Extensions" and the chat say so.

- Shows the steps of a longer task above the message field; the agent ticks them off.

- Takes comments on the lines of a change in the chat: the button at the line number, or the arrow keys
  from line to line. They are collected and go to the agent with the next message.

- "Terminal" opens a shell in the folder of the task, on Windows PowerShell, elsewhere your login shell.
  It is yours alone: the agent neither sees nor uses it. What runs in it goes on while it is hidden or
  another task is in front, and ends with "Close", with the task or with the app. There is one for each task.

- Lists the files in the chat with their size in tokens. Add project files by a part of their path or
  any text file with "Browse…"; the model cannot edit those marked read-only. The list can change only
  between two answers and starts anew (with `file` and `read` of the config) when the agent restarts.

- Undoes the agent's last change, one after the other: the files get the content they had before, and
  the commit is removed. It refuses when a file was changed since, or when the commit is not the
  latest one or already pushed. Only changes of the running session can be undone.

- Lists the earlier chats of the project, to continue or delete them. Restarting the agent continues
  the chat shown; "New chat" begins another one.

- The panel on the right has a tab each for the files, the last change and the chats. It collapses to a
  narrow bar with the button at its top; the app remembers that for the next start.

- "Knowledge" shows the memory of the agents: short notes about the workspace and about you. You can search, write, change
  and delete them, or delete all at once; no agent has to run (`src-tauri/src/notes.rs`). An agent writes one only after you have allowed it.

  The tab "Documents" connects knowledge areas with topics of a persuader-server. It
  loads what is new when it opens. Changes of the user go to the server only when they upload them there, document by
  document, and what was changed on both sides is for them to settle. Notes stay local. Agents search with the tool
  `search_documents`: the server answers by meaning for its topics, and the files in `.persuader/docs/` are searched by words.
  Agent profiles and agents of a team are limited to areas with `knowledge` in the settings.

- "Models" lists the models of the configured provider and the custom ones from `llm.providers`, and of your provider
  profiles with context window and prices. Profiles, own models and prices are stored in `models.json`
  and work in the terminal, too (see the [README](https://github.com/UXMichael/persuader#model-library-provider-profiles-own-models-and-prices)).
  A profile names the environment variable with its API key, never the key. Stars mark favorites, and
  hidden models are not offered as a choice. A model that no server lists is added with "Add model" at its source.

- "Extensions" installs packages for persuader from the
  catalog, a folder, a Git repository or the [persuader-servers](https://github.com/UXMichael/persuader-server) you are
  signed in to on the page "Teams", shows what they contain, and allows, updates, turns off or
  removes them. A new version has to be allowed again. The agents of the app use
  the MCP servers and agent profiles of an extension from their next start on; skills, commands, prompts and hooks are for the command
  line tool. See [Extensions](https://github.com/UXMichael/persuader#extensions).

- Shows below each answer its tokens and estimated costs, and below the message field those of the
  session and how full the context window is. The numbers in detail appear when the pointer rests on
  them. See [Tokens and costs](https://github.com/UXMichael/persuader#tokens-and-costs).

- "Teams" in the top bar and "Portfolios" and "Projects" on the dashboard show those of a persuader-server, with
  programmes and boards, after PM². These teams consist of people; those of agents are called AI Teams. You sign in in
  your browser; the token stays in `~/.persuader/servers.json`, which only the Rust side reads and which other
  persuader tools share. These boards are separate from those on the page "Boards": of the agents only those of workflows reach them.
- Work items have a priority (MoSCoW) and attachments, and go to a person or to "Claude". With "Connect Claude Desktop"
  this program is its MCP server for the boards (`src-tauri/src/mcp.rs`), see [docs/claude-desktop.md](../docs/claude-desktop.md).
- The page of a project on the server has its workflows of agents. Everybody who works in the project draws them: steps for
  agents, decisions, approvals and other workflows, and the lines between them. "Start" runs one on this computer
  (`src/workflows.tsx`, `src-tauri/src/workflows.rs`, crate `persuader-runs` of persuader-server), in a workspace with its config and your approval rules:
  - Each step is an agent of its own, which gets the role, the task and the results of the steps before it as its first message.
  - You can write to an agent while it works. It reads that after its answer, and answers again; "Interrupt" ends the
    answer and hands it over at once. persuader forgets an interrupted answer, so the agent gets its task again and a list
    of what it did. Your messages count until the step is done, also after a pause or a failure.
  - An agent can get access to the project: it reads boards, work items and milestones, or also creates and changes them,
    after asking you (`tools.rs` of `persuader-runs`). It cannot delete, and only you move an item to Done. "Project
    planner" is a workflow to begin with: one agent proposes milestones and stories, you approve, another creates them.
  - The folder needs no Git. With Git, a run can work in a worktree of its own.
  - MCP servers of a workflow run only after you have allowed exactly their definition. It names environment variables,
    never their values. Its agents ask before they edit, run or call something, just like in a chat.
  - Steps next to each other work at the same time. Those that edit files get a Git worktree each if the folder is
    clean, and their commits are merged before the next step. A conflict stops the run and keeps the worktree. Without Git, or
    with open changes, they work one after the other. Branches wait for each other after every step.
  - In the browser you can start a workflow for this computer, too, for example on the way ("On my computer"). The app works it off in the
    background (`src-tauri/src/computer.rs`, `claims/` of `persuader-runs`), with your sign-in and only your own runs: in the workspace that
    belongs to the project, in a Git worktree and branch of its own, or without files if no workspace belongs to it. Its questions go to
    the browser. MCP servers only start if you have allowed them here before.
  - Therefore the app stays in the notification area after you have closed its window, as long as you are signed in to a server.
    "This app" in the settings turns that off. On Linux it only works while the window is open or minimized.
  - A run is in `~/.persuader/runs/` until the server has all of it. It goes on while the window is closed: an icon in the
    notification area brings the window back or quits, and the system tells when a run needs you or is over. On Linux the
    window is minimized instead. Quitting pauses the run; "Continue" starts interrupted and failed steps again. The server need not be reachable meanwhile.
  - On request the whole run gets a worktree, which you merge or delete like that of a task.
- "Dashboard" shows cards. "ToDo" opens all work items of the persuader-server that are assigned to you, "My Team" the
  boards on which your teams work. The cards say how many work items, projects of your teams and boards there are; a click leads to the board on the page "Projects".
  The cards "Portfolios" and "Projects" open these pages, which have no entry of their own in the top bar. A link there leads
  back to the cards. The
  server's own interface has no dashboard.
- "Agent workflows" on the dashboard is the overview of the workflows, and the only entry to it. It shows the open runs on
  this computer, of all servers and also without a connection, to pause, continue and end them; it starts the
  workflows of all projects and lists the last runs that the server knows (`RunsPage` in packages/projects).
  When an administrator has released a runner for a project (persuader-server 0.26), you choose where a workflow runs. The
  page then also shows the runs on the server and what their agents ask you, and the card on the dashboard counts these
  questions. The app does not notify you of them while it is closed or on another page.
- "Usage" sums up tokens and costs of app and terminal by day or month, by model and by workspace. The
  numbers come from the log in `~/.persuader/usage/`.

- The model next to the message field changes the model of this chat only, not the config.

- Its own settings (appearance, open workspaces, their folders and projects, favorite and hidden models) are in `gui.json` next to the
  user config; "Settings" > "This app" shows them. What the agent does stays in the config files that
  the terminal reads, too.

- Asks before the agent calls an external tool. "Always allow" lasts until the agent stops; without a
  decision the tool does not run. `yes-always` and `brave` in the config switch most questions off, the page “Tools and approvals” sets it for each tool.
- An agent can ask with a form of fields, choices, key figures and a bar chart, in the chat and in workflows. You may leave it
  unanswered. Your answer allows nothing, and forms that ask for passwords or keys are refused. The rule `ask_user: never`
  takes the tool away.

- Speaks English and German. The box in the top bar and "This app" in the settings change it at once; without a choice
  the app follows the system. Names of options, answers of the model and messages of persuader itself
  (errors, output of commands) stay as they are.

## Languages

The texts are in `src/locales/<language>/` (i18next with react-i18next), a file for each area: `chat`,
`tasks`, `sidebar`, `settings` (the form), `pages` (titles of the settings pages), `validation`, `models`,
`knowledge`, `team`, `extensions`, `usage`, `setup`, `dialogs`, `agent` (the bar with the agent and its notes), `app`
(header), `components` (texts of the component library) and `common` (words that every area uses, such as "Save").

- A component gets its texts with `const t = useTexts()` and `t("chat:composer.send")`, other code with `t` from
  `src/i18n.ts`. The compiler knows the keys. Numbers and dates go through `formatNumber` and `formatDate`.
- State keeps no finished texts, or they stay behind when the language changes: keep what the text is about, or a
  function (`Wording`) that words it when it is shown.
- Texts that come from persuader in English have their translation in `locales/de/sources/`, with the English text
  as the key: descriptions of the config schema (`config.json`), names of modes, commands and answers
  (`agent.json`) and the extension catalog (`catalog.json`). An unknown text is shown in English. After a change of
  such a text `src/i18n.test.tsx` fails until its translation follows.
- For another language: a folder in `src/locales/` like `de/`, its entries in `src/i18n.ts` (`LANGUAGES`,
  `resources`, `SOURCES`) and in `Language` of `src-tauri/src/settings.rs`.

## Development

Needs the submodule `core/` (`git submodule update --init`), Node.js, pnpm and the
[Tauri prerequisites](https://tauri.app/start/prerequisites/). [DEVELOP.md](../DEVELOP.md) has the details.

```sh
pnpm install
pnpm tauri dev                 # run with hot reload
pnpm test                      # frontend tests
pnpm build                     # type check and build the frontend into dist/
cargo test -p persuader-desktop   # Rust side; needs dist/, so run `pnpm build` once before
pnpm bundle                    # installer, in target/release/bundle/
```

Buttons, fields, navigation and the other building blocks come from the component library in
[`packages/glut`](../packages/glut/README.md); `pnpm storybook` there shows them all. What is useful
without persuader belongs there, `src/styles.css` only arranges the parts.
The bundled fonts are under the SIL Open Font License, see `public/licenses/`.

The logo is `app-icon.svg` (window header and favicon); after a change, `pnpm tauri icon app-icon.svg`
regenerates `src-tauri/icons/` (keep only the files that are there now). `core/src/cli/banner.rs` shows the
same motif as ASCII art in the terminal, `ForgeSymbol` in `packages/glut` is the animated version that
the app shows while the model thinks (a test compares the shapes).

`pnpm bundle` packs the app, on Windows with the Visual C++ runtime (`src-tauri/tauri.bundle.conf.json`). The Windows installer needs no
administrator rights; it loads the WebView2 runtime if Windows lacks it. It is not signed, so
SmartScreen warns when it was downloaded. macOS and Linux packages are untested.

`PERSUADER_RUST_CONFIG_DIR=<dir>` makes the app use another user config directory, for trying things
out without touching your own.
