import {
  Badge,
  Button,
  ChoiceCards,
  Drawer,
  Entry,
  EntryList,
  Notice,
  Panel,
  PlusIcon,
  SummaryCard,
  SummaryGrid,
} from "@uxmichael/glut";
import { useCallback, useState, type FormEvent } from "react";
import { useProjects } from "../context.tsx";
import { useAction, useFailureText, useLoaded } from "../hooks.ts";
import { MARKS } from "../kinds.tsx";
import { useNews } from "../news.ts";
import { createFrom, needsProject, TEMPLATES, type Template } from "../templates.ts";
import { useTexts } from "../texts.ts";
import { problemsOf, type WorkflowAgent } from "../workflows.ts";
import { AgentForm } from "./AgentForm.tsx";
import { isAtField, NameFields } from "./NameFields.tsx";

/** The workflows and agents of a project. */
export function Workflows({ project }: { project: string }) {
  const { api, navigate } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const { value, error, reload } = useLoaded(useCallback(() => api.getWorkflows(project), [api, project]));
  useNews(reload);
  const [open, setOpen] = useState<"workflow" | { agent: WorkflowAgent | null } | null>(null);
  // An older server has no workflows.
  if (!value) return error && error.code !== "not_found" ? <Notice kind="danger" title={word(error)} /> : null;

  const { agents, workflows, work } = value;
  const projectAccess = !!value.project_access;
  return (
    <>
      <Panel
        small
        kind={MARKS.workflow}
        title={t("flow.title")}
        subtitle={t("flow.subtitle")}
        actions={
          work && (
            <Button small variant="primary" purpose="start" icon={<PlusIcon />} onClick={() => setOpen("workflow")}>
              {t("flow.new")}
            </Button>
          )
        }
      >
        {workflows.length === 0 && <p className="p-muted">{t("flow.none")}</p>}
        <SummaryGrid aria-label={t("flow.title")}>
          {workflows.map(({ id, name, description, definition, version }) => {
            const gaps = problemsOf(definition).length;
            return (
              <SummaryCard
                key={id}
                kind={MARKS.workflow}
                title={name}
                badge={
                  gaps > 0 ? (
                    <Badge state="incomplete">{t("flow.gaps", { count: gaps })}</Badge>
                  ) : (
                    <Badge state="done">{t("flow.ready")}</Badge>
                  )
                }
                detail={
                  description || `${t("flow.steps", { count: definition.steps.length })} · ${t("flow.version", { version })}`
                }
                onOpen={() => navigate(`/workflows/${id}`)}
              />
            );
          })}
        </SummaryGrid>
      </Panel>
      <Panel
        small
        kind={MARKS.agent}
        title={t("agents.title")}
        subtitle={t("agents.subtitle")}
        actions={
          work && (
            <Button small purpose="start" icon={<PlusIcon />} onClick={() => setOpen({ agent: null })}>
              {t("agents.new")}
            </Button>
          )
        }
      >
        {agents.length === 0 && <p className="p-muted">{t("agents.none")}</p>}
        <EntryList aria-label={t("agents.title")}>
          {agents.map((agent) => (
            <Entry
              key={agent.id}
              kind={MARKS.agent}
              title={agent.name}
              meta={agent.definition.model ?? t("agents.usualModel")}
              badges={
                <>
                  <Badge outline>{t(`agents.${agent.definition.mode}`)}</Badge>
                  {agent.definition.project && agent.definition.project !== "none" && (
                    <Badge outline>{t(`agents.accessBadge.${agent.definition.project}`)}</Badge>
                  )}
                </>
              }
              description={agent.description || undefined}
              actions={
                work && (
                  <Button
                    small
                    aria-label={t("agents.editNamed", { name: agent.name })}
                    onClick={() => setOpen({ agent })}
                  >
                    {t("agents.edit")}
                  </Button>
                )
              }
            />
          ))}
        </EntryList>
      </Panel>
      {open === "workflow" && (
        <Drawer className="p-side" title={t("flow.new")} onClose={() => setOpen(null)}>
          <NewWorkflow
            project={project}
            agents={agents}
            projectAccess={projectAccess}
            onDone={(id) => navigate(`/workflows/${id}`)} />
        </Drawer>
      )}
      {open !== null && open !== "workflow" && (
        <Drawer
          key={open.agent?.id}
          className="p-side"
          title={open.agent ? t("agents.editTitle", { name: open.agent.name }) : t("agents.new")}
          onClose={() => setOpen(null)}
        >
          <AgentForm
            project={project}
            agent={open.agent}
            projectAccess={projectAccess}
            models={modelsOf(agents)}
            onDone={() => {
              setOpen(null);
              reload();
            }}
            onDeleted={() => {
              setOpen(null);
              reload();
            }}
          />
        </Drawer>
      )}
    </>
  );
}

export const modelsOf = (agents: readonly WorkflowAgent[]) =>
  agents.flatMap(({ definition }) => (definition.model ? [definition.model] : []));

function NewWorkflow(props: {
  project: string;
  agents: WorkflowAgent[];
  /** Whether the server knows agents that work with the project. */
  projectAccess: boolean;
  onDone: (id: string) => void;
}) {
  const { project, agents, projectAccess, onDone } = props;
  const { api } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const [template, setTemplate] = useState<Template>("empty");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const { failure, run } = useAction();
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    const create = () => createFrom(template, api, t, project, { name, description }, agents);
    if (!(await run(async () => onDone(await create())))) setSaving(false);
  };
  return (
    <form className="p-stack" onSubmit={(event) => void save(event)}>
      {failure && !isAtField(failure) && <Notice kind="danger" title={word(failure)} />}
      <NameFields
        name={name}
        onName={setName}
        description={description}
        onDescription={setDescription}
        failure={failure}
      />
      <ChoiceCards
        label={t("template.title")}
        options={TEMPLATES.filter((value) => projectAccess || !needsProject(value)).map((value) => ({
          value,
          title: t(`template.${value}.name`),
          detail: t(`template.${value}.about`),
        }))}
        value={template}
        onChange={(next) => {
          // The name of the template, as long as nobody has written one.
          if (name.trim() === "" || name === t(`template.${template}.name`)) {
            setName(next === "empty" ? "" : t(`template.${next}.name`));
          }
          setTemplate(next);
        }}
      />
      <div className="p-row p-row--end">
        <Button type="submit" variant="primary" state={saving ? "loading" : undefined}>
          {saving ? t("saving") : t("save")}
        </Button>
      </div>
    </form>
  );
}
