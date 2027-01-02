# @uxmichael/persuader-projects

The pages with which a persuader-server manages portfolios, programmes, projects, teams and boards after
[PM²](https://pm2.europa.eu), the project management method of the European Commission. The interface of
[persuader-server](https://github.com/UXMichael/persuader-server) and persuader-workbench show the same ones.

They are React components on top of `@uxmichael/glut`, in English and German, and need nothing of the application but
a way to send requests:

```tsx
import "@uxmichael/glut/styles.css";
import "@uxmichael/persuader-projects/styles.css";
import { areaOf, createApi, createCall, ProjectPages, ProjectsProvider } from "@uxmichael/persuader-projects";

const api = createApi(
  createCall(async (method, path, body) => {
    const response = await fetch(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, body: await response.json().catch(() => null) };
  }),
);

<ProjectsProvider value={{ api, me, language: "en", navigate, openLink }}>
  <ProjectPages path="/portfolios" />
</ProjectsProvider>;
```

- `ProjectPages` shows the page at an address: `/portfolios`, `/projects`, `/teams`, `/boards/<id>` (with `/items/<number>` also
  a work item on it) and the pages of
  one portfolio, programme or project below them. `areaOf` says which entry of the navigation an address belongs to.
- `TodoPage` and `MyTeamPage` show the work items of the signed-in user on all boards and the boards of their teams.
  They have no address: an application that wants them renders them inside the provider, as the dashboard of
  persuader-workbench does. `useOwnItems` and `useTeamWork` give it the same data, for example to count.
- The page of a project shows its milestones, and a new workflow can begin with a template (`src/templates.ts`). Both need
  persuader-server 0.21.
- Work items have priorities, attachments and can go to programs such as "Claude" with persuader-server 0.23; `OpenBoard.agents`
  says whether a server knows them. `saveFile` lets an application ask where a file goes; without it the browser downloads it.
- With persuader-server 0.37 work items have predecessors and successors and can move to another board;
  `OpenBoard.candidates` says whether a server knows them.
- `RunsPage` starts the workflows of all projects and shows their last runs, also without an address. `RunList` shows any
  runs and stops them; it needs only a `LanguageContext`, so it works without a connection to the server.
- With persuader-server 0.26 a runner beside the server can work off runs. Then `StartRun` lets the user choose where a
  workflow runs, `RunsPage` shows the runs on the server and what they ask the user, and the page of a run asks at its step.
  All of this works without a `WorkflowTool`, so also in a browser. `useQuestions` gives an application the open questions.
- With persuader-server 0.35 workflows start by themselves: the page of a workflow makes its schedules (`src/parts/Schedules.tsx`),
  `RunsPage` lists those of all projects. Only a runner starts them, never the application.
- `/workflows/<id>` draws a workflow of agents and `/workflows/<id>/runs/<run>` shows what happened in one run. The pages run
  nothing. An application that can gives `workflows`, a `WorkflowTool`: a form that starts a run, the runs of this
  computer, how to pause, go on and decide, and what an agent does at the moment. With `tryOut` it also offers trial runs
  (`src/parts/TrialView.tsx`), in which the user answers in place of the agents. With `draft` a model proposes a drawing from a
  wish in words (`src/parts/DraftView.tsx`), which the user takes over or not.
- `navigate` is called with such an address. An application without addresses keeps it in its state.
- `live` lets the pages show the changes of others at once: `createLive(connectBrowser("/api/v1/live"))` in a browser. An
  application that holds the token elsewhere gives `createLive` a `Connect` of its own. Without `live`, or while there
  is no connection, they ask every 10 seconds. `useNews` does the same for a page of the application.
- `projectExtra` adds a part of the application to the page of a project, `boardExtra` to that of a board.
- What somebody may do comes from the server with every answer; the pages only show it.
- The texts of documents and the descriptions of work items are untrusted Markdown: no HTML, no pictures, and links go through `openLink`.

`src/locales/artefacts.*.json` has the documents of PM² with their purpose and sections, which become the template of
a new document. The words follow the PM² guides of the European Commission, which allow reuse when the source is named;
the explanations are our own.

## Development

```sh
pnpm typecheck && pnpm test
pnpm storybook          # all pages with a made-up server (src/testing.tsx)
pnpm build-storybook
```
