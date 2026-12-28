import { Notice, SummaryCard, SummaryGrid } from "@uxmichael/glut";
import { useProjects } from "../context.tsx";
import { useFailureText } from "../hooks.ts";
import { useTexts } from "../texts.ts";
import { useTeamBoards } from "../work.ts";

/** The boards of the user's teams, by team. The application puts a title around it. */
export function MyTeamPage() {
  const { navigate } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const { value: teams, error } = useTeamBoards();

  return (
    <div className="p-page">
      <p className="p-muted">{t("myTeam.subtitle")}</p>
      {error && <Notice kind="danger" title={word(error)} />}
      {!teams && !error && <p className="p-muted">{t("loading")}</p>}
      {teams?.length === 0 && (
        <Notice kind="info" title={t("myTeam.none")}>
          <p>{t("myTeam.noneHint")}</p>
        </Notice>
      )}
      {teams?.map(({ team, boards }) => {
        const name = team?.name ?? t("myTeam.noTeam");
        return (
          <section key={team?.id ?? ""} className="p-stack">
            <div>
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
                  title={board.name}
                  detail={project.name}
                  figures={[
                    { label: t("projects.open"), value: board.open },
                    { label: t("projects.done"), value: board.done },
                  ]}
                  onOpen={() => navigate(`/boards/${board.id}`)}
                />
              ))}
            </SummaryGrid>
          </section>
        );
      })}
    </div>
  );
}
