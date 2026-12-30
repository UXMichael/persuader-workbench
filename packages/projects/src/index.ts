// The pages for portfolios, programmes, projects, teams and boards of a persuader-server. They need the styles of
// @uxmichael/glut and of this package (styles.css), and a `ProjectsProvider` around them.
export * from "./api.ts";
export * from "./workflows.ts";
export { ProjectsProvider, type LocalRun, type ProjectsContext, type WorkflowTool } from "./context.tsx";
export { ITEM_MARKS, MARKS } from "./kinds.tsx";
export { useNews } from "./news.ts";
export { asFailure, forgetKept, useAction, useKept, useLoaded, type Loaded } from "./hooks.ts";
export { connectBrowser, createLive, type Connect, type Connection, type Live } from "./live.ts";
export { MyTeamPage } from "./pages/MyTeamPage.tsx";
export { TodoPage } from "./pages/TodoPage.tsx";
export { moved } from "./pages/BoardPage.tsx";
export { LANE_TONES } from "./parts/tones.ts";
export { AREAS, areaOf, isWide, ProjectPages, type Area } from "./ProjectPages.tsx";
export type { Language } from "./texts.ts";
export { missingBoards, teamBoards, useOwnItems, useTeamBoards, type BoardOfProject, type OwnItem, type MissingBoards, type TeamBoards } from "./work.ts";
