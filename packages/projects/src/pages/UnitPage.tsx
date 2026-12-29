import {
  ArrowLeftIcon,
  Badge,
  Button,
  Drawer,
  Entry,
  EntryList,
  Notice,
  Panel,
  PlusIcon,
  SummaryCard,
  SummaryGrid,
  TabPanel,
  Tabs,
  TextLink,
} from "@uxmichael/glut";
import { useCallback, useState } from "react";
import type { Project, ProjectTeam, UnitDetails, UnitKind } from "../api.ts";
import { useProjects } from "../context.tsx";
import { useAction, useFailureText, useLoaded } from "../hooks.ts";
import { MARKS } from "../kinds.tsx";
import { useNews } from "../news.ts";
import { BoardForm } from "../parts/BoardForm.tsx";
import { Milestones } from "../parts/Milestones.tsx";
import { Documents } from "../parts/Documents.tsx";
import { History } from "../parts/History.tsx";
import { Question } from "../parts/Question.tsx";
import { Roles } from "../parts/Roles.tsx";
import { Steps } from "../parts/Steps.tsx";
import { isOver, linkOf, pathOf, StatusBadge, UnitTable } from "../parts/unit.tsx";
import { Workflows } from "../parts/Workflows.tsx";
import { WorkBar } from "../parts/WorkBar.tsx";
import { UnitForm } from "../parts/UnitForm.tsx";
import { useTexts } from "../texts.ts";
import { within } from "./PortfoliosPage.tsx";

export const TABS = ["overview", "documents", "roles", "history"] as const;
export type Tab = (typeof TABS)[number];

/** A portfolio, programme or project: where it is, what is in it, its documents, roles and decisions. */
export function UnitPage({ id, tab }: { id: string; tab: Tab }) {
  const { api, navigate } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const { value, error, reload } = useLoaded(
    useCallback(async () => {
      const unit = await api.getUnit(id);
      return { unit, project: unit.kind === "project" ? await api.getProject(id) : null };
    }, [api, id]),
  );
  useNews(reload);
  const [open, setOpen] = useState<"edit" | "delete" | null>(null);
  const { failure, run } = useAction();
  const shown = failure ?? error;
  if (!value) return shown ? <Notice kind="danger" title={word(shown)} /> : null;

  const { unit, project } = value;
  const { kind, parent } = unit;
  const all = project ? "/projects" : "/portfolios";
  const waiting = unit.documents.filter(({ document }) => document?.state === "submitted").length;

  return (
    <div className="p-page">
      <TextLink className="p-back" icon={<ArrowLeftIcon />} onClick={() => navigate(all)}>
        {project ? t("projects.back") : t("units.back")}
      </TextLink>
      <Panel
        kind={MARKS[kind]}
        title={unit.name}
        subtitle={unit.description}
        actions={
          <div className="p-row">
            {unit.manage && <Button onClick={() => setOpen("edit")}>{t("units.edit")}</Button>}
            {unit.can_delete && (
              <Button variant="ghost" purpose="remove" onClick={() => setOpen("delete")}>
                {t("units.delete")}
              </Button>
            )}
          </div>
        }
      >
        <div className="p-stack">
          {shown && <Notice kind="danger" title={word(shown)} />}
          {open === "delete" && (
            <Question
              title={t(project ? "projects.deleteQuestion" : "units.deleteQuestion", { name: unit.name })}
              note={t(project ? "projects.deleteNote" : "units.deleteNote")}
              yes={t("units.delete")}
              onYes={async () => {
                setOpen(null);
                if (await run(() => (project ? api.deleteProject(id) : api.deleteUnit(id)))) navigate(all);
              }}
              onNo={() => setOpen(null)}
            />
          )}
          <div className="p-row">
            <Badge kind={MARKS[kind]}>{t(`units.kind.${kind}`)}</Badge>
            {kind !== "portfolio" && <StatusBadge status={unit.status} />}
            {unit.priority !== null && (
              <Badge outline>
                {t("units.priority")} {unit.priority}
              </Badge>
            )}
            {parent &&
              (parent.open ? (
                <TextLink {...linkOf(parent.kind)} onClick={() => navigate(pathOf(parent))}>
                  {t("units.partOf", { name: parent.name })}
                </TextLink>
              ) : (
                <span className="p-muted">{t("units.partOf", { name: parent.name })}</span>
              ))}
          </div>
          {kind !== "portfolio" && <Steps unit={unit} onChanged={reload} />}
        </div>
      </Panel>
      <Tabs
        id="unit"
        label={t("units.tabs.label")}
        items={TABS.map((value) => ({
          value,
          label: t(`units.tabs.${value}`),
          count: value === "documents" ? waiting : undefined,
        }))}
        value={tab}
        onChange={(next) => navigate(next === "overview" ? pathOf(unit) : `${pathOf(unit)}/${next}`)}
      />
      <TabPanel tabs="unit" value="overview" current={tab}>
        {project ? <ProjectParts project={project} onChanged={reload} /> : <Contents unit={unit} />}
      </TabPanel>
      <TabPanel tabs="unit" value="documents" current={tab}>
        <Panel small kind={MARKS.document} title={t("documents.title")}>
          <Documents unit={unit} />
        </Panel>
      </TabPanel>
      <TabPanel tabs="unit" value="roles" current={tab}>
        <Panel small kind={MARKS.team} title={t("roles.title")} subtitle={t("roles.subtitle")}>
          {tab === "roles" && <Roles unit={id} kind={kind} governance={unit} onChanged={reload} />}
        </Panel>
      </TabPanel>
      <TabPanel tabs="unit" value="history" current={tab}>
        <Panel small title={t("units.tabs.history")}>
          {tab === "history" && <History unit={unit} />}
        </Panel>
      </TabPanel>
      {open === "edit" && (
        <UnitForm
          kind={kind}
          unit={project ?? unit}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

/** The programmes and projects of a portfolio or programme. */
function Contents({ unit }: { unit: UnitDetails }) {
  const { api, navigate } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const { value: overview, error, reload } = useLoaded(api.getOverview);
  useNews(reload);
  const [creating, setCreating] = useState<UnitKind | null>(null);
  const units = overview ? within(overview.units, unit.id) : null;
  return (
    <Panel
      small
      title={t("units.contents")}
      actions={
        !isOver(unit.status) && (
          <div className="p-row">
            {overview?.create_programme_in.includes(unit.id) && (
              <Button small purpose="start" icon={<PlusIcon />} onClick={() => setCreating("programme")}>
                {t("units.newProgramme")}
              </Button>
            )}
            {overview?.create_project_in.includes(unit.id) && (
              <Button small variant="primary" purpose="start" icon={<PlusIcon />} onClick={() => setCreating("project")}>
                {t("projects.new")}
              </Button>
            )}
          </div>
        )
      }
    >
      {error && <Notice kind="danger" title={word(error)} />}
      {units?.length === 0 && <p className="p-muted">{t("units.empty")}</p>}
      {!!units?.length && <UnitTable label={t("units.contents")} units={units} />}
      {creating && (
        <UnitForm
          key={creating}
          kind={creating}
          unit={null}
          parent={unit.id}
          onClose={() => setCreating(null)}
          onDone={(id) => navigate(pathOf({ kind: creating, id }))}
        />
      )}
    </Panel>
  );
}

/** The boards and teams of a project. */
function ProjectParts({ project, onChanged }: { project: Project; onChanged: () => void }) {
  const { navigate, projectExtra } = useProjects();
  const t = useTexts();
  const [adding, setAdding] = useState(false);
  return (
    <div className="p-page">
      <Panel
        small
        kind={MARKS.board}
        title={t("boards.title")}
        actions={
          project.manage && (
            <Button small variant="primary" purpose="start" icon={<PlusIcon />} onClick={() => setAdding(true)}>
              {t("boards.new")}
            </Button>
          )
        }
      >
        {project.boards.length === 0 && <p className="p-muted">{t("boards.none")}</p>}
        <SummaryGrid aria-label={t("boards.title")}>
          {project.boards.map((board) => (
            <SummaryCard
              key={board.id}
              kind={MARKS.board}
              title={board.name}
              detail={project.teams.find((team) => team.id === board.team_id)?.name ?? t("boards.noTeam")}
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
      </Panel>
      <Milestones project={project} onChanged={onChanged} />
      <Workflows project={project.id} />
      {projectExtra?.(project, onChanged)}
      <Panel small kind={MARKS.team} title={t("projects.teams")}>
        {project.teams.length === 0 && <p className="p-muted">{t("projects.onlyAdmins")}</p>}
        <EntryList aria-label={t("projects.teams")}>
          {project.teams.map((team) => (
            <TeamEntry key={team.id} team={team} />
          ))}
        </EntryList>
      </Panel>
      {adding && (
        <Drawer className="p-side" title={t("boards.new")} onClose={() => setAdding(false)}>
          <BoardForm
            project={project.id}
            teams={project.teams}
            board={null}
            onDone={(board) => navigate(`/boards/${board}`)}
          />
        </Drawer>
      )}
    </div>
  );
}

function TeamEntry({ team }: { team: ProjectTeam }) {
  const t = useTexts();
  const names = (role: string) => team.members.filter((member) => member.role === role).map(({ name }) => name);
  const [leads, members] = [names("lead"), names("member")];
  return (
    <Entry
      title={team.name}
      description={
        [
          ...(leads.length ? [t("projects.leads", { names: leads.join(", ") })] : []),
          ...(members.length ? [t("projects.members", { names: members.join(", ") })] : []),
        ].join(" · ") || t("projects.nobody")
      }
    />
  );
}
