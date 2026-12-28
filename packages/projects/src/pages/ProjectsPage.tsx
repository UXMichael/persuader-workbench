import { Button, Notice, Panel, PlusIcon, SummaryCard, SummaryGrid } from "@uxmichael/glut";
import { useState } from "react";
import { useProjects } from "../context.tsx";
import { useFailureText, useLoaded } from "../hooks.ts";
import { MARKS } from "../kinds.tsx";
import { useNews } from "../news.ts";
import { PhaseBar, StatusBadge } from "../parts/unit.tsx";
import { UnitForm } from "../parts/UnitForm.tsx";
import { useTexts } from "../texts.ts";

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

export function ProjectsPage() {
  const { api, me, navigate } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const { value: projects, error, reload } = useLoaded(api.listProjects);
  const { value: teams, reload: reloadTeams } = useLoaded(api.listTeams);
  useNews(reload);
  useNews(reloadTeams);
  const [creating, setCreating] = useState(false);
  const own = teams?.filter(({ manage }) => manage).map(({ id }) => id) ?? [];
  const canCreate = me.role === "admin" || own.length > 0;

  return (
    <Panel
      kind={MARKS.project}
      title={t("projects.title")}
      subtitle={t("projects.subtitle")}
      actions={
        canCreate && (
          <Button variant="primary" purpose="start" icon={<PlusIcon />} onClick={() => setCreating(true)}>
            {t("projects.new")}
          </Button>
        )
      }
    >
      {error && <Notice kind="danger" title={word(error)} />}
      {projects?.length === 0 && (
        <Notice kind="info" title={t("projects.none")}>
          <p className="p-muted">{t("projects.noneHint")}</p>
        </Notice>
      )}
      {!!projects?.length && (
        <SummaryGrid aria-label={t("projects.title")}>
          {projects.map((project) => (
            <SummaryCard
              key={project.id}
              kind={MARKS.project}
              title={project.name}
              badge={<StatusBadge status={project.status} />}
              detail={[
                ...(project.parent ? [project.parent.name] : []),
                project.teams.map(({ name }) => name).join(", ") || t("projects.noTeam"),
              ].join(" · ")}
              figures={[
                { label: t("boards.title"), value: project.boards.length },
                { label: t("projects.open"), value: sum(project.boards.map(({ open }) => open)) },
                { label: t("projects.done"), value: sum(project.boards.map(({ done }) => done)) },
              ]}
              onOpen={() => navigate(`/projects/${project.id}`)}
            >
              <PhaseBar unit={project} />
            </SummaryCard>
          ))}
        </SummaryGrid>
      )}
      {creating && (
        <UnitForm
          kind="project"
          unit={null}
          // Of a lead with one team it is clear which one.
          teams={me.role !== "admin" && own.length === 1 ? own : []}
          onClose={() => setCreating(false)}
          onDone={(id) => navigate(`/projects/${id}`)}
        />
      )}
    </Panel>
  );
}
