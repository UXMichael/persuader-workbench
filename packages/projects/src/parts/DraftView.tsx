import { Badge, Button, Disclosure, Entry, EntryList, Field, FlowChart, Notice, Panel, Textarea, TextLink } from "@uxmichael/glut";
import { useEffect, useRef, useState } from "react";
import { useProjects, type WorkflowTool } from "../context.tsx";
import { useAction, useFailureText, useKept } from "../hooks.ts";
import { MARKS } from "../kinds.tsx";
import { createProposed, withNewSteps } from "../templates.ts";
import { useTexts } from "../texts.ts";
import { visible, visibleFile } from "../visible.ts";
import {
  isSameDefinition,
  problemsOf,
  type Definition,
  type FlowStep,
  type ProjectWorkflows,
  type ProposedAgent,
  type WorkflowProposal,
} from "../workflows.ts";
import { chartLines, chartSteps, useCosts } from "./flow.tsx";

interface Kept {
  draft: WorkflowProposal;
  /** The drawing for which it was made. */
  base: Definition;
}

const MAX_WISH = 20_000;

/** Lets a model propose the drawing. Nothing of it counts before the user takes it over. */
export function DraftView(props: {
  id: string;
  label: string;
  definition: Definition;
  all: ProjectWorkflows;
  /** The name of the project, under which the use of the model is listed. */
  project: string;
  draft: NonNullable<WorkflowTool["draft"]>;
  ModelField: WorkflowTool["ModelField"];
  /** The agents of the drawing exist by then. */
  onTake: (definition: Definition) => void;
}) {
  const { id, label, definition, all, project, draft, ModelField, onTake } = props;
  const { api } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const costs = useCosts();
  const [wish, setWish] = useKept(`draft ${id} wish`, "");
  const [model, setModel] = useKept<string | null>("draft model", null);
  const [kept, setKept] = useKept<Kept | null>(`draft ${id}`, null);
  const [problem, setProblem] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [taking, setTaking] = useState(false);
  const { failure, run } = useAction();
  const asked = useRef<AbortController | null>(null);
  const [asking, setAsking] = useState(false);
  useEffect(() => () => asked.current?.abort(), []);

  const proposal = kept && isSameDefinition(kept.base, definition) ? kept.draft : null;
  const shown = proposal?.definition ?? definition;
  // For the next wish and the drawing they are like those that exist.
  const agents = [...all.agents, ...(proposal?.agents ?? []).map((agent) => ({ ...agent, version: 0, updated_at: "" }))];
  const gaps = proposal ? problemsOf(shown).length : 0;
  const gone = proposal ? definition.steps.filter((step) => !shown.steps.some((other) => other.id === step.id)) : [];
  const step = shown.steps.find((step) => step.id === chosen);

  const ask = async () => {
    if (asking || wish.trim() === "") return;
    const controller = new AbortController();
    asked.current = controller;
    setAsking(true);
    setProblem("");
    try {
      const workflows = all.workflows.map((one) => (one.id === id ? { ...one, definition: shown } : one));
      const next = await draft({ agents, workflows }, id, wish, model, project, controller.signal);
      if (controller.signal.aborted) return;
      // What an earlier proposal has added is no agent of the project yet.
      const used = new Set(next.definition.steps.map((step) => ("agent" in step ? step.agent : null)));
      const earlier = (proposal?.agents ?? []).filter((agent) => used.has(agent.id));
      setKept({
        draft: { ...next, agents: [...earlier, ...next.agents], definition: withNewSteps(next.definition, shown) },
        base: definition,
      });
      setWish("");
      setChosen(null);
    } catch (error) {
      if (!controller.signal.aborted) setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      if (asked.current === controller) setAsking(false);
    }
  };
  const stop = () => {
    asked.current?.abort();
    setAsking(false);
  };
  const take = async () => {
    if (!proposal) return;
    setTaking(true);
    const isTaken = await run(async () => {
      onTake(await createProposed(proposal, api, all.project.id, all.agents));
    });
    setTaking(false);
    if (isTaken) setKept(null);
  };

  const badge = (step: FlowStep) => {
    if (!proposal) return undefined;
    const before = definition.steps.find(({ id }) => id === step.id);
    if (!before) return <Badge tone="info">{t("draft.new")}</Badge>;
    return isSameStep(before, step) ? undefined : <Badge outline>{t("draft.changed")}</Badge>;
  };

  return (
    <div className="p-flow p-flow--open">
      <FlowChart
        label={label}
        steps={chartSteps(shown, { agents, workflows: all.workflows }, t, {
          badge,
          problems: proposal ? problemsOf(shown) : undefined,
        })}
        lines={chartLines(shown, t)}
        value={step ? { step: step.id } : null}
        onChange={(value) => setChosen(value && "step" in value ? value.step : null)}
      />
      <Panel small title={t("draft.title")}>
        <div className="p-stack">
          {!proposal && <p className="p-muted">{t("draft.about")}</p>}
          {step && (
            <section className="p-stack p-stack--close" aria-label={step.name}>
              <div className="p-row p-spread">
                <h3 className="p-title">{visible(step.name)}</h3>
                <TextLink onClick={() => setChosen(null)}>{t("close")}</TextLink>
              </div>
              <p className="p-written">{step.task ? visibleFile(step.task) : t("draft.noTask")}</p>
            </section>
          )}
          <div className="p-stack" aria-live="polite">
            {problem && (
              <Notice kind="danger" title={t("draft.failed")}>
                <p className="p-written">{visibleFile(problem)}</p>
              </Notice>
            )}
            {proposal && !asking && (
              <section className="p-decision p-stack" aria-label={t("draft.proposal")}>
                <h3 className="p-title">{t("draft.proposal")}</h3>
                {proposal.note && <p className="p-written">{visibleFile(proposal.note)}</p>}
                {gone.length > 0 && (
                  <p className="p-written">{t("draft.gone", { names: gone.map(({ name }) => visible(name)).join(", ") })}</p>
                )}
                {gaps > 0 && <Notice kind="warn" title={t("flow.gaps", { count: gaps })}>{t("draft.gapsNote")}</Notice>}
                {proposal.agents.length > 0 && <NewAgents agents={proposal.agents} />}
                {failure && <Notice kind="danger" title={word(failure)} />}
                <div className="p-row">
                  <Button small variant="primary" state={taking ? "loading" : undefined} onClick={() => void take()}>
                    {t("draft.take")}
                  </Button>
                  <Button small disabled={taking} onClick={() => setKept(null)}>
                    {t("draft.reject")}
                  </Button>
                </div>
                <p className="p-muted">{t("draft.takeHint")}</p>
                <p className="p-muted">{[visible(proposal.model), costs([proposal])].filter(Boolean).join(" · ")}</p>
              </section>
            )}
          </div>
          <form
            className="p-stack"
            onSubmit={(event) => {
              event.preventDefault();
              void ask();
            }}
          >
            <Field label={t(proposal ? "draft.again" : "draft.wish")} hint={t(proposal ? "draft.againHint" : "draft.wishHint")}>
              {(control) => (
                <Textarea
                  {...control}
                  rows={5}
                  maxLength={MAX_WISH}
                  readOnly={asking}
                  value={wish}
                  onChange={({ target }) => setWish(target.value)}
                />
              )}
            </Field>
            <Field label={t("draft.model")} hint={t("draft.modelHint")}>
              {(control) => (
                <ModelField id={control.id} describedBy={control["aria-describedby"]} value={model} onChange={setModel} />
              )}
            </Field>
            <div className="p-row">
              <Button
                small
                type="submit"
                purpose="start"
                variant={proposal ? undefined : "primary"}
                state={asking ? "loading" : undefined}
                disabled={wish.trim() === "" || taking}
              >
                {t(asking ? "draft.asking" : "draft.ask")}
              </Button>
              {asking && (
                <Button small onClick={stop}>
                  {t("draft.stop")}
                </Button>
              )}
            </div>
          </form>
        </div>
      </Panel>
    </div>
  );
}

/** What matters to the user; where it is drawn does not. */
function isSameStep(one: FlowStep, other: FlowStep) {
  const agent = (step: FlowStep) => ("agent" in step ? (step.agent ?? null) : null);
  return one.name === other.name && one.kind === other.kind && one.task === other.task && agent(one) === agent(other);
}

/** What they may do is the point: the user gives it to them by taking the proposal over. */
function NewAgents({ agents }: { agents: readonly ProposedAgent[] }) {
  const t = useTexts();
  return (
    <div className="p-stack p-stack--close">
      <h4 className="p-title">{t("draft.agents")}</h4>
      <EntryList aria-label={t("draft.agents")}>
        {agents.map(({ id, name, description, definition: { role, mode, project } }) => (
          <Entry
            key={id}
            kind={MARKS.agent}
            title={visible(name)}
            description={visible(description) || undefined}
            badges={
              <>
                <Badge outline>{t(`agents.${mode}`)}</Badge>
                {project && project !== "none" && <Badge outline>{t(`agents.accessBadge.${project}`)}</Badge>}
              </>
            }
          >
            <Disclosure summary={t("draft.role")}>
              <p className="p-written">{visibleFile(role)}</p>
            </Disclosure>
          </Entry>
        ))}
      </EntryList>
    </div>
  );
}
