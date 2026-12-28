import { LabelsProvider } from "@uxmichael/glut";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Api, Me, Project } from "./api.ts";
import type { Live } from "./live.ts";
import { LanguageContext, useTexts, type Language } from "./texts.ts";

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
  /** More about a project, below its boards. `reload` reads the project again. */
  projectExtra?: (project: Project, reload: () => void) => ReactNode;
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
