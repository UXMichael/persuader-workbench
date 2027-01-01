import { Badge, Button, Disclosure, Field, FlowChart, Notice, Panel, Textarea, TextLink } from "@uxmichael/glut";
import { useEffect, useState } from "react";
import type { WorkflowTool } from "../context.tsx";
import { useTexts } from "../texts.ts";
import {
  INPUT,
  placeholder,
  type Definition,
  type FlowLine,
  type FlowStep,
  type ProjectWorkflows,
  type RunRecord,
  type Trial,
  type TrialReply,
} from "../workflows.ts";
import { chartLines, chartSteps } from "./flow.tsx";
import { Markdown } from "./Markdown.tsx";
import { own, wentAlong } from "./RunView.tsx";
import { useTask } from "./StartRun.tsx";

/** Somebody who types does not need each letter tried out. */
const PAUSE = 250;

const keyOf = ({ step, round }: { step: string; round: number }) => `${step} ${round}`;

/** The step of a record, also inside of another workflow, and the lines that leave it. */
function placeOf(path: string, definition: Definition, { workflows }: ProjectWorkflows): { step?: FlowStep; ways: FlowLine[] } {
  const parts = path.split("/");
  let inside: Definition | undefined = definition;
  for (const part of parts.slice(0, -1)) {
    const around: FlowStep | undefined = inside?.steps.find(({ id }) => id === part.replace(/:\d+$/, ""));
    inside =
      around?.kind === "workflow" ? workflows.find(({ id }) => id === around.workflow)?.definition : undefined;
  }
  const id = parts.at(-1);
  return {
    step: inside?.steps.find((step) => step.id === id),
    ways: inside?.lines.filter(({ from }) => from === id) ?? [],
  };
}

/** Goes through a drawing with the user in place of the agents. Nothing of it is kept. */
export function TrialView(props: {
  id: string;
  label: string;
  definition: Definition;
  all: ProjectWorkflows;
  tryOut: NonNullable<WorkflowTool["tryOut"]>;
}) {
  const { id, label, definition, all, tryOut } = props;
  const t = useTexts();
  // What the user has typed for a real run is a good beginning, but a trial does not change it.
  const [task] = useTask(id);
  const [input, setInput] = useState(task);
  const [answers, setAnswers] = useState<Record<string, TrialReply>>({});
  /** In the order in which they were made: to decide again forgets what was decided after it. */
  const [decisions, setDecisions] = useState<TrialReply[]>([]);
  const [trial, setTrial] = useState<Trial | null>(null);
  const [problem, setProblem] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);

  useEffect(() => {
    let isCurrent = true;
    const workflows = all.workflows.map((one) => (one.id === id ? { ...one, definition } : one));
    const timer = setTimeout(() => {
      tryOut({ agents: all.agents, workflows }, id, input, [...Object.values(answers), ...decisions])
        .then((trial) => {
          if (!isCurrent) return;
          setTrial(trial);
          setProblem("");
        })
        .catch((error: unknown) => isCurrent && setProblem(error instanceof Error ? error.message : String(error)));
    }, PAUSE);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [all, id, definition, input, answers, decisions, tryOut]);

  const records = trial?.records ?? [];
  const isOf = (step: string) => (record: RunRecord) => record.step === step || record.step.startsWith(`${step}:`);
  const shown = chosen === null ? records : records.filter(isOf(chosen));
  const open = records.filter(({ state }) => state === "waiting");
  const failed = records.find(({ state }) => state === "failed");
  const chosenName = definition.steps.find((step) => step.id === chosen)?.name ?? "";
  const promptOf = (record: RunRecord) => trial?.told.find((told) => keyOf(told) === keyOf(record))?.prompt;
  const decide = (reply: TrialReply) => setDecisions((decisions) => [...decisions, reply]);

  const badge = (id: string) => {
    const last = own(records).findLast(({ step }) => step === id);
    if (!last) return undefined;
    const isOpen = records.some((record) => record.state === "waiting" && isOf(id)(record));
    return (
      <>
        <StateBadge state={isOpen ? "waiting" : last.state} />
        {last.round > 1 && <Badge outline>{t("runs.round", { round: last.round })}</Badge>}
      </>
    );
  };

  return (
    <div className="p-flow p-flow--open">
      <FlowChart
        label={label}
        steps={chartSteps(definition, all, t, { badge: (step) => badge(step.id) })}
        lines={chartLines(definition, t, (line) => (wentAlong(records, line) ? "done" : undefined))}
        value={chosen === null ? null : { step: chosen }}
        onChange={(value) =>
          setChosen(value && "step" in value && definition.steps.some(({ id }) => id === value.step) ? value.step : null)
        }
      />
      <Panel
        small
        title={t("trial.title")}
        actions={
          <Button
            small
            disabled={decisions.length === 0 && Object.keys(answers).length === 0}
            onClick={() => {
              setDecisions([]);
              setAnswers({});
            }}
          >
            {t("trial.restart")}
          </Button>
        }
      >
        <div className="p-stack">
          <p className="p-muted">{t("trial.about")}</p>
          {problem && <Notice kind="danger" title={problem} />}
          <div className="p-stack" aria-live="polite">
            {trial?.state === "done" && <Notice kind="ok" title={t("trial.done")} />}
            {failed && (
              <Notice kind="danger" title={t("trial.failed")}>
                <p>
                  {failed.name}: {failed.message}
                </p>
              </Notice>
            )}
            {open.map((record) => (
              <OpenDecision
                key={keyOf(record)}
                record={record}
                prompt={promptOf(record)}
                {...placeOf(record.step, definition, all)}
                onDecide={decide}
              />
            ))}
          </div>
          <Field label={t("trial.input")} hint={t("trial.inputHint", { input: placeholder(INPUT) })}>
            {(control) => (
              <Textarea {...control} rows={3} maxLength={20000} value={input} onChange={({ target }) => setInput(target.value)} />
            )}
          </Field>
          <section className="p-stack p-stack--close">
            <div className="p-row p-spread">
              <h3 className="p-title">{chosen === null ? t("runs.steps") : t("trial.only", { name: chosenName })}</h3>
              {chosen !== null && <TextLink onClick={() => setChosen(null)}>{t("trial.all")}</TextLink>}
            </div>
            {shown.length === 0 && trial && <p className="p-muted">{t("runs.nothing")}</p>}
            {shown.map((record) => {
              const key = keyOf(record);
              const { step, ways } = placeOf(record.step, definition, all);
              const at = decisions.findIndex((reply) => keyOf(reply) === key);
              const answer = answers[key];
              return (
                <Happened
                  key={key}
                  record={record}
                  prompt={promptOf(record)}
                  ways={ways.filter((way) => record.ways?.includes(way.id)).map((way) => wayName(way, step, t))}
                  answer={step?.kind === "agent" ? (answer?.kind === "answer" ? answer.text : "") : undefined}
                  onAnswer={(text) =>
                    setAnswers(({ [key]: _, ...others }) =>
                      text === ""
                        ? others
                        : { ...others, [key]: { step: record.step, round: record.round, kind: "answer", text } },
                    )
                  }
                  onAgain={at < 0 || record.state !== "done" ? undefined : () => setDecisions(decisions.slice(0, at))}
                />
              );
            })}
          </section>
        </div>
      </Panel>
    </div>
  );
}

function wayName(way: FlowLine, step: FlowStep | undefined, t: ReturnType<typeof useTexts>): string {
  if (step?.kind === "approval") return t(way.outcome === "returned" ? "flow.returned" : "flow.approved");
  return way.name || t("flow.otherwise");
}

function StateBadge({ state }: { state: RunRecord["state"] }) {
  const t = useTexts();
  if (state === "waiting") return <Badge state="incomplete">{t("trial.open")}</Badge>;
  return <Badge state={state}>{t(`runs.stepState.${state}`)}</Badge>;
}

/** A way that the user has to choose: in place of an agent, or as the one who approves. */
function OpenDecision(props: {
  record: RunRecord;
  prompt?: string;
  step?: FlowStep;
  ways: FlowLine[];
  onDecide: (reply: TrialReply) => void;
}) {
  const { record, prompt, step, ways, onDecide } = props;
  const t = useTexts();
  const [note, setNote] = useState("");
  const at = { step: record.step, round: record.round };
  const decide = (approved: boolean) => onDecide({ ...at, kind: "approval", approved, note });
  return (
    <section className="p-decision p-stack" aria-label={`${t("trial.next")}: ${record.name}`}>
      <div className="p-row p-spread">
        <h3 className="p-title">{step?.kind === "approval" ? record.name : t("trial.decideFor", { name: record.name })}</h3>
        {record.round > 1 && <Badge outline>{t("runs.round", { round: record.round })}</Badge>}
      </div>
      {step?.kind === "approval" ? (
        <>
          {record.message && <Markdown text={record.message} />}
          <Field label={t("runs.note")} hint={t("runs.noteHint")}>
            {(control) => (
              <Textarea {...control} rows={2} maxLength={20000} value={note} onChange={({ target }) => setNote(target.value)} />
            )}
          </Field>
          <div className="p-row">
            <Button small variant="primary" onClick={() => decide(true)}>
              {t("runs.approve")}
            </Button>
            <Button small disabled={note.trim() === ""} onClick={() => decide(false)}>
              {t("runs.giveBack")}
            </Button>
          </div>
        </>
      ) : (
        <>
          {prompt && <Told prompt={prompt} />}
          <div className="p-row">
            {ways.map((way) => (
              <Button key={way.id} small onClick={() => onDecide({ ...at, kind: "way", line: way.id })}>
                {way.name}
              </Button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

const Told = ({ prompt }: { prompt: string }) => {
  const t = useTexts();
  return (
    <Disclosure summary={t("trial.told")}>
      <p className="p-written">{prompt}</p>
    </Disclosure>
  );
};

function Happened(props: {
  record: RunRecord;
  prompt?: string;
  /** Where it went on, if not along all lines. */
  ways: string[];
  /** What the user has written in place of the agent; undefined for steps without one. */
  answer?: string;
  onAnswer: (text: string) => void;
  onAgain?: () => void;
}) {
  const { record, prompt, ways, answer, onAnswer, onAgain } = props;
  const t = useTexts();
  const { name, round, state, result } = record;
  return (
    <Disclosure
      summary={
        <span className="p-row">
          {name}
          {round > 1 && <Badge outline>{t("runs.round", { round })}</Badge>}
          {state !== "done" && <StateBadge state={state} />}
        </span>
      }
    >
      <div className="p-stack">
        {ways.length > 0 && <p className="p-written">{t("trial.chosen", { names: ways.join(", ") })}</p>}
        {prompt && <Told prompt={prompt} />}
        {answer === undefined
          ? result && ways.length === 0 && <Markdown text={result} />
          : state === "done" && (
              <Field label={t("trial.answer")} hint={t("trial.answerHint")}>
                {(control) => (
                  <Textarea
                    {...control}
                    rows={3}
                    maxLength={20000}
                    placeholder={answer === "" ? result : undefined}
                    value={answer}
                    onChange={({ target }) => onAnswer(target.value)}
                  />
                )}
              </Field>
            )}
        {onAgain && (
          <div className="p-row">
            <Button small aria-label={t("trial.againNamed", { name, round })} onClick={onAgain}>
              {t("trial.again")}
            </Button>
          </div>
        )}
      </div>
    </Disclosure>
  );
}
