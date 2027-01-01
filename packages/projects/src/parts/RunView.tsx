import {
  Badge,
  CopyButton,
  Disclosure,
  Drawer,
  FlowChart,
  Notice,
  Panel,
  TextLink,
} from "@uxmichael/glut";
import { useState, type ReactNode } from "react";
import { useProjects, type LocalRun } from "../context.tsx";
import { STEP_MARKS } from "../kinds.tsx";
import { useDates, useTexts } from "../texts.ts";
import { isRunOver, START, type Definition, type FlowLine, type OpenRun, type RunQuestion, type RunRecord } from "../workflows.ts";
import { chartLines, chartSteps, RecordBadge, useCosts, useRunnerProblem, type Named } from "./flow.tsx";
import { Markdown } from "./Markdown.tsx";
import { Decide, RunQuestionForm } from "./Questions.tsx";

/** The records of the steps of the workflow itself, not of those inside of others. */
export const own = (records: readonly RunRecord[]) => records.filter(({ step }) => !step.includes("/"));
/** Whether a run has taken a line. */
export const wentAlong = (records: readonly RunRecord[], line: FlowLine) =>
  line.from === START
    ? records.length > 0
    : own(records).some(
        ({ step, state, ways }) => step === line.from && state === "done" && (!ways || ways.includes(line.id)),
      );
const lastOf = (records: readonly RunRecord[], step: string) => records.findLast((record) => record.step === step);

/** How often the step that ran most has run. */
export const roundOf = ({ records }: OpenRun) => Math.max(1, ...own(records).map(({ round }) => round));

/** What a run has done, on the version of the workflow that it began with. */
export function RunView(props: {
  run: OpenRun;
  /** The same run on this computer, which can answer and go on. */
  local: LocalRun | null;
  /** What a run on a runner asks the user, null when it does not ask them. */
  questions: readonly RunQuestion[] | null;
  onAnswered: () => void;
  definition: Definition;
  named: Named;
  label: string;
}) {
  const { run, local, questions, onAnswered, definition, named, label } = props;
  const t = useTexts();
  const costs = useCosts();
  const formatDate = useDates();
  const wordProblem = useRunnerProblem();
  const problem = local?.problem ?? wordProblem(run);
  const asks = local?.asks ?? (questions ?? []).filter(({ kind }) => kind === "permission").map(({ step }) => step);
  // Opens where somebody is needed.
  const isAsking = ({ state, step }: RunRecord) => state === "running" && asks.includes(step);
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const needed = run.records.find((record) => record.state === "waiting" || isAsking(record)) ?? run.records.find(({ state }) => state === "failed");
  const selected = chosen === undefined ? (needed?.step.split(/[:/]/)[0] ?? null) : chosen;
  const step = definition.steps.find(({ id }) => id === selected);
  const goesOn = run.state === "running" || run.state === "waiting";

  const badge = (id: string): ReactNode => {
    const inside = run.records.findLast((record) => record.step.startsWith(`${id}:`) && (record.state === "waiting" || isAsking(record)));
    const record = lastOf(run.records, id);
    if (!record) return undefined;
    return (
      <>
        <RecordBadge record={inside ?? record} goesOn={goesOn} asks={asks} />
        {record.round > 1 && <Badge outline>{t("runs.round", { round: record.round })}</Badge>}
      </>
    );
  };
  const records = step
    ? run.records.filter((record) => record.step === step.id || record.step.startsWith(`${step.id}:`))
    : run.records;

  return (
    <div className="p-flow p-flow--open">
      <FlowChart
        label={label}
        steps={chartSteps(definition, named, t, { badge: (step) => badge(step.id) })}
        lines={chartLines(definition, t, (line) => (wentAlong(run.records, line) ? "done" : undefined))}
        value={step ? { step: step.id } : null}
        onChange={(value) => setChosen(value && "step" in value ? value.step : null)}
      />
      {step ? (
        <Drawer key={step.id} className="p-flow-side" title={step.name} meta={<Badge kind={STEP_MARKS[step.kind]}>{t(`flow.kind.${step.kind}`)}</Badge>} onClose={() => setChosen(null)}>
          <div className="p-stack">
            {run.task && (
              <Disclosure summary={t("runs.input")}>
                <p className="p-written">{run.task}</p>
              </Disclosure>
            )}
            {records.length === 0 && <p className="p-muted">{t("runs.nothing")}</p>}
            {records.toReversed().map((record, index) => (
              <RecordDetails
                key={`${record.step} ${record.round}`}
                run={run}
                record={record}
                isFirst={index === 0}
                canDecide={local !== null}
                questions={questions}
                onAnswered={onAnswered}
                asks={asks}
                goesOn={goesOn}
              />
            ))}
          </div>
        </Drawer>
      ) : (
        <Panel small title={t("runs.title", { name: run.user ?? t("items.formerUser") })} subtitle={formatDate(run.started_at)}>
          <div className="p-stack">
            {problem && !isRunOver(run.state) && <Notice kind="warn" title={problem} />}
            {local?.unsent && <Notice kind="info" title={t("runs.unsent")} />}
            {!local && !run.runner && !isRunOver(run.state) && <Notice kind="info" title={t("runs.elsewhere")} />}
            {run.runner && (
              <p className="p-muted">
                {run.runner.name ? t("runs.runner.at", { name: run.runner.name }) : t("runs.runner.none")}
              </p>
            )}
            {run.runner?.branch && (
              <section className="p-stack p-stack--close">
                <h3 className="p-title">{t("runs.branch.title")}</h3>
                <p className="p-written">
                  <code>{run.runner.branch}</code>
                </p>
                <p className="p-muted">{t("runs.branch.hint", { repository: run.runner.repository ?? "" })}</p>
                <div className="p-row">
                  <CopyButton small text={run.runner.branch} copied={t("runs.branch.copied")} failed={t("runs.branch.failed")}>
                    {t("runs.branch.copy")}
                  </CopyButton>
                </div>
              </section>
            )}
            <section className="p-stack p-stack--close">
              <h3 className="p-title">{t("runs.input")}</h3>
              {run.task ? <p className="p-written">{run.task}</p> : <p className="p-muted">{t("runs.noInput")}</p>}
            </section>
            {costs(run.records) && (
              <section className="p-stack p-stack--close">
                <h3 className="p-title">{t("runs.usage")}</h3>
                <p className="p-written">{costs(run.records)}</p>
              </section>
            )}
            <section className="p-stack p-stack--close">
              <h3 className="p-title">{t("runs.steps")}</h3>
              <ul className="p-happened" aria-label={t("runs.steps")}>
                {own(run.records).map((record) => (
                  <li key={`${record.step} ${record.round}`} className="p-row p-spread">
                    <TextLink onClick={() => setChosen(record.step)}>{record.name}</TextLink>
                    <span className="p-row">
                      {record.round > 1 && <Badge outline>{t("runs.round", { round: record.round })}</Badge>}
                      <RecordBadge record={record} goesOn={goesOn} asks={asks} />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </Panel>
      )}
    </div>
  );
}

function RecordDetails(props: {
  run: OpenRun;
  record: RunRecord;
  isFirst: boolean;
  canDecide: boolean;
  questions: readonly RunQuestion[] | null;
  onAnswered: () => void;
  asks: readonly string[];
  goesOn: boolean;
}) {
  const { run, record, isFirst, canDecide, questions, onAnswered, asks, goesOn } = props;
  const { workflows } = useProjects();
  const t = useTexts();
  const costs = useCosts();
  const isAtWork = record.state === "running" && goesOn;
  const own = questions?.filter(({ step, round }) => step === record.step && round === record.round) ?? [];
  const isWaiting = record.state === "waiting" && !isRunOver(run.state);
  const facts = [record.model, costs([record])].filter(Boolean).join(" · ");
  return (
    <Disclosure
      open={isFirst || record.state === "waiting" || isAtWork || undefined}
      summary={
        <span className="p-row">
          {record.step.includes("/") && record.name}
          <span>{t("runs.round", { round: record.round })}</span>
          <RecordBadge record={record} goesOn={goesOn} asks={asks} />
        </span>
      }
    >
      <div className="p-stack">
        {facts && <p className="p-muted">{facts}</p>}
        {record.state === "failed" && record.message && <Notice kind="danger" title={record.message} />}
        {record.state === "waiting" && record.message && <Markdown text={record.message} />}
        {record.result && <Markdown text={record.result} />}
        {canDecide && isAtWork && workflows && (
          <workflows.Activity run={run.id} step={record.step} round={record.round} />
        )}
        {canDecide && isWaiting && workflows && (
          <Decide
            name={`${run.id} ${record.step} ${record.round}`}
            onDecide={(approved, note) => workflows.decide(run.id, record.step, record.round, approved, note)}
          />
        )}
        {own.map((question) => (
          <RunQuestionForm key={question.id} question={question} onAnswered={onAnswered} />
        ))}
        {/* The question comes a moment after the step, and goes before the runner has read the answer. */}
        {questions && isWaiting && own.length === 0 && <p className="p-muted">{t("questions.underWay")}</p>}
      </div>
    </Disclosure>
  );
}
