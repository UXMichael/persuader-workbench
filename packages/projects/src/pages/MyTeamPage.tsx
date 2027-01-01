import { Button, Emblem, Notice, SummaryCard, SummaryGrid } from "@uxmichael/glut";
import { useCallback } from "react";
import { useProjects } from "../context.tsx";
import { useFailureText, useLoaded } from "../hooks.ts";
import { MARKS } from "../kinds.tsx";
import { WorkBar } from "../parts/WorkBar.tsx";
import { useTexts } from "../texts.ts";
import { useNews } from "../news.ts";
import { missingBoards, useTeamWork, type MissingBoards } from "../work.ts";

/** The boards of the user's teams, by team. The application puts a title around it. */
export function MyTeamPage() {
  const { navigate } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const { value, error } = useTeamWork();
  const teams = value?.teams;

  return (
    <div className="p-page">
      <p className="p-muted">{t("myTeam.subtitle")}</p>
      {error && <Notice kind="danger" title={word(error)} />}
      {!teams && !error && <p className="p-muted">{t("loading")}</p>}
      {teams?.length === 0 && <NoBoards />}
      {teams?.map(({ team, boards }) => {
        const name = team?.name ?? t("myTeam.noTeam");
        return (
          <section key={team?.id ?? ""} className="p-stack">
            <div className="p-team-head">
              <Emblem {...MARKS.team} small />
              <h3 className="p-title">{name}</h3>
              <p className="p-muted">
                {team
                  ? t("projects.members", { names: team.members.map(({ name }) => name).join(", ") })
                  : t("myTeam.noTeamHint")}
              </p>
            </div>
            <SummaryGrid aria-label={t("myTeam.boardsOf", { name })}>
              {boards.map(({ project, board }) => (
                <SummaryCard
                  key={board.id}
                  kind={MARKS.board}
                  title={board.name}
                  detail={project.name}
                  figures={[
                    { label: t("projects.open"), value: board.open },
                    { label: t("projects.done"), value: board.done },
                  ]}
                  onOpen={() => navigate(`/boards/${board.id}`)}
                >
                  <WorkBar work={board} />
                </SummaryCard>
              ))}
            </SummaryGrid>
          </section>
        );
      })}
    </div>
  );
}

/** Where the missing link between the user and a board can be made. */
const PLACES = { no_team: "/teams", no_project: "/projects", no_board: "/projects", other_team: "/projects" } satisfies Record<
  MissingBoards["reason"],
  string
>;

/** Says what is missing between the user and a board. */
function NoBoards() {
  const { api, me, navigate } = useProjects();
  const t = useTexts();
  const { value, reload } = useLoaded(
    useCallback(async () => {
      const [projects, teams] = await Promise.all([api.listProjects(), api.listTeams()]);
      return missingBoards(projects, teams, me.id);
    }, [api, me.id]),
  );
  useNews(reload);
  if (!value) {
    return (
      <Notice kind="info" title={t("myTeam.none")}>
        <p>{t("myTeam.noneHint")}</p>
      </Notice>
    );
  }
  const { reason, teams, projects } = value;
  const names = (all: { name: string }[]) => all.map(({ name }) => name).join(", ");
  const [first, ...others] = projects;
  return (
    <Notice kind="info" title={t(`myTeam.why.${reason}`, { name: me.name })}>
      <p>{t(`myTeam.help.${reason}`, { teams: names(teams), projects: names(projects) })}</p>
      <Button small onClick={() => navigate(first && others.length === 0 ? `/projects/${first.id}` : PLACES[reason])}>
        {first && others.length === 0
          ? t("myTeam.openProject", { name: first.name })
          : t(reason === "no_team" ? "myTeam.openTeams" : "myTeam.openProjects")}
      </Button>
    </Notice>
  );
}
