import type { ReactNode } from "react";
import { BoardPage } from "./pages/BoardPage.tsx";
import { DocumentPage } from "./pages/DocumentPage.tsx";
import { PortfoliosPage } from "./pages/PortfoliosPage.tsx";
import { ProjectsPage } from "./pages/ProjectsPage.tsx";
import { TeamsPage } from "./pages/TeamsPage.tsx";
import { TABS, UnitPage } from "./pages/UnitPage.tsx";

/** The areas with an entry in the navigation; their addresses are `/<area>`. */
export const AREAS = ["portfolios", "projects", "teams"] as const;
export type Area = (typeof AREAS)[number];

/** The area of an address, or null when these pages do not have it. */
export function areaOf(path: string): Area | null {
  const [, area] = path.split("/");
  if (area === "boards") return "projects";
  return AREAS.find((known) => known === area) ?? null;
}

/** Boards take all the width there is. */
export const isWide = (path: string) => path.startsWith("/boards/");

/**
 * The page at an address: `/portfolios`, `/projects`, `/teams`, `/boards/<id>`, also with `/items/<number>`, and
 * `/portfolios/<id>` or `/projects/<id>` with `/documents`, `/documents/<artefact>`, `/roles` or `/history`. Null for any other.
 */
export function ProjectPages({ path }: { path: string }): ReactNode {
  const [, area, id, part, artefact] = path.split("/");
  if (area === "teams") return <TeamsPage />;
  if (area === "boards" && id) {
    const item = part === "items" ? Number(artefact) : NaN;
    return <BoardPage key={`${id} ${item}`} id={id} item={Number.isInteger(item) ? item : undefined} />;
  }
  if (area !== "portfolios" && area !== "projects") return null;
  if (!id) return area === "projects" ? <ProjectsPage /> : <PortfoliosPage />;
  if (part === "documents" && artefact) {
    return <DocumentPage key={`${id} ${artefact}`} unit={id} artefact={artefact} back={`/${area}/${id}/documents`} />;
  }
  return <UnitPage key={id} id={id} tab={TABS.find((tab) => tab === part) ?? "overview"} />;
}
