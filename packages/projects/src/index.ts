// The pages for portfolios, programmes, projects, teams and boards of a persuader-server. They need the styles of
// @uxmichael/glut and of this package (styles.css), and a `ProjectsProvider` around them.
export * from "./api.ts";
export { ProjectsProvider, type ProjectsContext } from "./context.tsx";
export { asFailure, useAction, useLoaded, type Loaded } from "./hooks.ts";
export { connectBrowser, createLive, type Connect, type Connection, type Live } from "./live.ts";
export { moved } from "./pages/BoardPage.tsx";
export { AREAS, areaOf, isWide, ProjectPages, type Area } from "./ProjectPages.tsx";
export type { Language } from "./texts.ts";
