// The page "Dashboard": a small workbench whose icons lead to the user's own work on the persuader-server, their
// work items ("ToDo") and the boards of their teams ("My Team"), and to its portfolios and projects, which have no other
// entry in the navigation. All these pages come from @uxmichael/persuader-projects.
// Only this app has the dashboard, the server's own interface does not.
import {
  Button,
  ChecklistArt,
  FlagArt,
  FoldersArt,
  Notice,
  PeopleArt,
  Workbench,
  WorkbenchIcon,
  WorkbenchIcons,
  WorkbenchWindow,
} from "@uxmichael/glut";
import { MyTeamPage, ProjectsProvider, TodoPage, useOwnItems, useTeamBoards, type Area } from "@uxmichael/persuader-projects";
import type { ReactNode } from "react";
import { useTexts } from "./i18n";
import { SessionNotice, useServerSession } from "./ServerView";
import { useSettings } from "./settings";

const PAGES = { todo: { Page: TodoPage, Picture: ChecklistArt }, team: { Page: MyTeamPage, Picture: PeopleArt } };
export type DashboardPage = keyof typeof PAGES;
/** They open outside of the dashboard, as they are when something else leads there. */
const AREAS = { portfolios: FoldersArt, projects: FlagArt } satisfies Partial<Record<Area, unknown>>;
export type DashboardArea = keyof typeof AREAS;
export const isOnDashboard = (area: Area): area is DashboardArea => area in AREAS;

export interface DashboardViewProps {
  /** The open page, null for the icons; it stays while the user is elsewhere in the app. */
  page: DashboardPage | null;
  onPage: (page: DashboardPage | null) => void;
  /** Shows the pages of the server at an address, or where they were. */
  onServer: (path?: string) => void;
}

export function DashboardView(props: DashboardViewProps) {
  const { settings, change } = useSettings();
  const t = useTexts();
  const { server } = settings;
  if (server === null) {
    return (
      <Desk
        {...props}
        problem={
          <Notice kind="info" title={t("dashboard:noServer")}>
            <p>{t("dashboard:noServerHint")}</p>
            <Button small variant="primary" onClick={() => props.onServer()}>
              {t("dashboard:connect")}
            </Button>
          </Notice>
        }
      />
    );
  }
  return (
    <SignedIn
      key={server}
      {...props}
      server={server}
      onSignIn={() => {
        void change({ kind: "server", url: null });
        props.onServer();
      }}
    />
  );
}

function SignedIn(props: DashboardViewProps & { server: string; onSignIn: () => void }) {
  const t = useTexts();
  const session = useServerSession(props.server, props.onServer);
  const { me, host, pages } = session;
  const detail = me ? t("server:account", { name: me.name, host }) : host;
  if (!pages) {
    const problem = <SessionNotice session={session} onSignIn={props.onSignIn} />;
    // Nothing is wrong while the server has not answered yet.
    return <Desk {...props} detail={detail} problem={me || session.failure ? problem : undefined} />;
  }
  return (
    <ProjectsProvider value={pages}>
      <Desk {...props} detail={detail} icons={<CountedIcons {...props} />}>
        {(Page) => <Page />}
      </Desk>
    </ProjectsProvider>
  );
}

function Desk(
  props: DashboardViewProps & {
    detail?: string;
    /** Why there are no pages. */
    problem?: ReactNode;
    icons?: ReactNode;
    children?: (Page: () => ReactNode) => ReactNode;
  },
) {
  const { page, onPage, detail, problem, icons, children } = props;
  const t = useTexts();
  return (
    <main className="dashboard">
      <Workbench title={t("dashboard:title")} detail={detail}>
        {page ? (
          <WorkbenchWindow
            title={t(`dashboard:page.${page}`)}
            // The provider of the pages has labels of its own, without this one.
            labels={{ close: t("close") }}
            onClose={() => onPage(null)}
          >
            {problem ?? children?.(PAGES[page].Page)}
          </WorkbenchWindow>
        ) : (
          <>
            {icons ?? <Icons {...props} />}
            {problem && (
              <WorkbenchWindow className="dashboard-message" title={t("dashboard:connection")}>
                {problem}
              </WorkbenchWindow>
            )}
          </>
        )}
      </Workbench>
    </main>
  );
}

type IconsProps = Pick<DashboardViewProps, "onPage" | "onServer">;

function Icons({ onPage, onServer, details }: IconsProps & { details?: Record<DashboardPage, string | undefined> }) {
  const t = useTexts();
  return (
    <WorkbenchIcons aria-label={t("dashboard:icons")}>
      {(Object.keys(PAGES) as DashboardPage[]).map((page) => {
        const { Picture } = PAGES[page];
        return (
          <WorkbenchIcon
            key={page}
            label={t(`dashboard:page.${page}`)}
            detail={details?.[page]}
            picture={<Picture />}
            onOpen={() => onPage(page)}
          />
        );
      })}
      {(Object.keys(AREAS) as DashboardArea[]).map((area) => {
        const Picture = AREAS[area];
        return (
          <WorkbenchIcon
            key={area}
            label={t(`dashboard:area.${area}`)}
            picture={<Picture />}
            onOpen={() => onServer(`/${area}`)}
          />
        );
      })}
    </WorkbenchIcons>
  );
}

/** Without an answer there are no numbers; the page behind the icon says why. */
function CountedIcons(props: IconsProps) {
  const t = useTexts();
  const { value: own } = useOwnItems();
  const { value: teams } = useTeamBoards();
  const boards = teams?.reduce((sum, { boards }) => sum + boards.length, 0);
  return (
    <Icons
      {...props}
      details={{
        todo: own ? t("dashboard:open", { count: own.items.length }) : undefined,
        team: boards === undefined ? undefined : t("dashboard:boards", { count: boards }),
      }}
    />
  );
}
