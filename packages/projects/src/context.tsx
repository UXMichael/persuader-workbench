import { LabelsProvider } from "@uxmichael/glut";
import { createContext, useContext, useMemo, type ComponentType, type ReactNode } from "react";
import type { Api, Me, OpenBoard, Project } from "./api.ts";
import type { Live } from "./live.ts";
import { LanguageContext, useTexts, type Language } from "./texts.ts";
import type { OpenRun, OpenWorkflow, ProjectWorkflows, Trial, TrialReply, WorkflowProposal } from "./workflows.ts";

/** A run on the computer of the user. */
export interface LocalRun extends OpenRun {
  /** Why it does not go on, in words. */
  problem?: string;
  /** The server does not have its last state yet. */
  unsent?: boolean;
  /** The steps whose agent waits for an answer of the user, which `WorkflowTool.Activity` asks for. */
  asks?: readonly string[];
}

/** How a run is stopped. Each takes its id. */
export interface RunControl {
  pause: (run: string) => Promise<void>;
  /** Goes on where it stopped; a step that failed starts again. */
  resume: (run: string) => Promise<void>;
  /** Ends it for good. */
  cancel: (run: string) => Promise<void>;
}

/** What an application adds that runs agents. Without it the pages draw workflows and show the runs of others. */
export interface WorkflowTool extends RunControl {
  /** A field for a model from the library of the user, null for the usual one. */
  ModelField: ComponentType<{
    id: string;
    describedBy?: string;
    value: string | null;
    onChange: (model: string | null) => void;
  }>;
  /** Asks for what a run needs and starts it. */
  StartForm: ComponentType<{ workflow: OpenWorkflow; onStarted: (run: string) => void }>;
  /** By which the server knows this computer, if it works off runs, too: it is no other place to choose. */
  useComputer?: () => string | null;
  /** Tells the runs of a workflow, or with null of all, on this computer now and after each change; returns how to stop. */
  watchRuns: (workflow: string | null, onRuns: (runs: LocalRun[]) => void) => () => void;
  /** Answers an approval; `step` and `round` are those of its record. */
  decide: (run: string, step: string, round: number, approved: boolean, note: string) => Promise<void>;
  /** Questions of the agent that works at a step, and what it does at the moment. */
  Activity: ComponentType<{ run: string; step: string; round: number }>;
  /**
   * Goes through a workflow without any agent, as far as the replies reach. `all` has the drawing in place of the saved
   * workflow. Without it the pages offer no trial runs.
   */
  tryOut?: (
    all: Pick<ProjectWorkflows, "agents" | "workflows">,
    workflow: string,
    input: string,
    given: readonly TrialReply[],
  ) => Promise<Trial>;
  /**
   * Lets a model propose the workflow from a wish in words, without saving anything. `all` has the drawing to begin with,
   * `model` is null for the usual one, `about` the name under which its use is listed. Without it the pages offer none.
   */
  draft?: (
    all: Pick<ProjectWorkflows, "agents" | "workflows">,
    workflow: string,
    wish: string,
    model: string | null,
    about: string,
    signal: AbortSignal,
  ) => Promise<WorkflowProposal>;
}

/** What the application gives the pages. */
export interface ProjectsContext {
  api: Api;
  me: Me;
  language: Language;
  /** Hears of the changes of others at once. Without it the pages ask from time to time. */
  live?: Live;
  /** Shows the page at an address such as `/projects/<id>`, see `ProjectPages`. */
  navigate: (path: string) => void;
  /** Opens a link in a document, `https:` or `http:`, outside of the application. */
  openLink: (url: string) => void;
  /** Lets the user save a file, `content` as Base64. Without it the browser downloads it. */
  saveFile?: (name: string, content: string) => Promise<unknown>;
  /** More about a project, below its boards. `reload` reads the project again. */
  projectExtra?: (project: Project, reload: () => void) => ReactNode;
  /** More about a board, above its lanes. */
  boardExtra?: (board: OpenBoard) => ReactNode;
  workflows?: WorkflowTool;
}

const Context = createContext<ProjectsContext | null>(null);

export const ProjectsProvider = ({ value, children }: { value: ProjectsContext; children: ReactNode }) => (
  <Context value={value}>
    <LanguageContext value={value.language}>
      <Labels>{children}</Labels>
    </LanguageContext>
  </Context>
);

/** The words of the components of Glut that the pages use. */
function Labels({ children }: { children: ReactNode }) {
  const t = useTexts();
  const labels = useMemo(
    () => ({
      drawer: { close: t("close") },
      kanbanBoard: {
        empty: t("boards.empty"),
        keys: t("boards.keys"),
        moved: (card: string, lane: string) => t("boards.moved", { card, lane }),
      },
      flowChart: {
        keys: t("flow.keys"),
        connect: (step: string) => t("flow.connect", { step }),
        connecting: (step: string) => t("flow.connecting", { step }),
        cancel: t("cancel"),
        line: (from: string, to: string, label: string) => t(label ? "flow.lineNamed" : "flow.line", { from, to, label }),
        moved: (step: string) => t("flow.moved", { step }),
        zoomIn: t("flow.zoomIn"),
        zoomOut: t("flow.zoomOut"),
        fit: t("flow.fit"),
      },
      formCard: {
        submit: t("form.submit"),
        dismiss: t("form.dismiss"),
        optional: t("form.optional"),
        none: t("form.none"),
        choose: t("form.choose"),
        missing: t("form.missing"),
        missingChoice: t("form.missingChoice"),
        notNumber: t("form.notNumber"),
        notDay: t("form.notDay"),
      },
      markdownEditor: {
        format: t("markdown.format"),
        bold: t("markdown.bold"),
        italic: t("markdown.italic"),
        heading: t("markdown.heading"),
        list: t("markdown.list"),
        numbers: t("markdown.numbers"),
        tasks: t("markdown.tasks"),
        quote: t("markdown.quote"),
        code: t("markdown.code"),
        link: t("markdown.link"),
        view: t("markdown.view"),
        write: t("markdown.write"),
        preview: t("markdown.preview"),
        empty: t("markdown.empty"),
      },
      typeahead: { noMatch: t("noMatch"), more: (count: number) => t("moreMatches", { count }) },
    }),
    [t],
  );
  return <LabelsProvider value={labels}>{children}</LabelsProvider>;
}

export function useProjects(): ProjectsContext {
  const context = useContext(Context);
  if (!context) throw new Error("The pages need a ProjectsProvider around them.");
  return context;
}
