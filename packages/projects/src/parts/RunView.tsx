import {
  Badge,
  Button,
  Disclosure,
  Drawer,
  Field,
  FlowChart,
  Notice,
  Panel,
  Textarea,
  TextLink,
} from "@uxmichael/glut";
import { useState, type ReactNode } from "react";
import { useProjects, type LocalRun } from "../context.tsx";
import { useAction, useFailureText, useKept } from "../hooks.ts";
import { STEP_MARKS } from "../kinds.tsx";
import { useDates, useTexts } from "../texts.ts";
import { isRunOver, type Definition, type FlowLine, type OpenRun, type RunRecord } from "../workflows.ts";
import { chartLines, chartSteps, RecordBadge, useCosts, type Named } from "./flow.tsx";
import { Markdown } from "./Markdown.tsx";

/** The records of the steps of the workflow itself, not of those inside of others. */
const own = (records: readonly RunRecord[]) => records.filter(({ step }) => !step.includes("/"));
const lastOf = (records: readonly RunRecord[], step: string) => records.findLast((record) => record.step === step);

/** How often the step that ran most has run. */
export const roundOf = ({ records }: OpenRun) => Math.max(1, ...own(records).map(({ round }) => round));

/** What a run has done, on the version of the workflow that it began with. */
export function RunView(props: {
  run: OpenRun;
  /** The same run on this computer, which can answer and go on. */
  local: LocalRun | null;
  definition: Definition;
  named: Named;
  label: string;
}) {
  const { run, local, definition, named, label } = props;
  const t = useTexts();
  const costs = useCosts();
  const formatDate = useDates();
  const asks = local?.asks ?? [];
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
  const wentAlong = (line: FlowLine) => {
    const from = own(run.records).filter((record) => record.step === line.from && record.state === "done");
    if (line.from === "start") return run.records.length > 0;
    return from.some(({ ways }) => !ways || ways.includes(line.id));
  };
  const records = step
    ? run.records.filter((record) => record.step === step.id || record.step.startsWith(`${step.id}:`))
    : run.records;

  return (
    <div className="p-flow p-flow--open">
      <FlowChart
        label={label}
        steps={chartSteps(definition, named, t, { badge: (step) => badge(step.id) })}
        lines={chartLines(definition, t, (line) => (wentAlong(line) ? "done" : undefined))}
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
                asks={asks}
                goesOn={goesOn}
              />
            ))}
          </div>
        </Drawer>
      ) : (
        <Panel small title={t("runs.title", { name: run.user ?? t("items.formerUser") })} subtitle={formatDate(run.started_at)}>
          <div className="p-stack">
            {local?.problem && !isRunOver(run.state) && <Notice kind="warn" title={local.problem} />}
            {local?.unsent && <Notice kind="info" title={t("runs.unsent")} />}
            {!local && !isRunOver(run.state) && <Notice kind="info" title={t("runs.elsewhere")} />}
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
  asks: readonly string[];
  goesOn: boolean;
}) {
  const { run, record, isFirst, canDecide, asks, goesOn } = props;
  const { workflows } = useProjects();
  const t = useTexts();
  const costs = useCosts();
  const isAtWork = record.state === "running" && goesOn;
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
        {canDecide && record.state === "waiting" && !isRunOver(run.state) && (
          <Decide run={run.id} record={record} />
        )}
      </div>
    </Disclosure>
  );
}

/** Lets a run go on after somebody has looked at it. */
function Decide({ run: id, record }: { run: string; record: RunRecord }) {
  const { workflows } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const [note, setNote, forgetNote] = useKept(`note ${id} ${record.step} ${record.round}`, "");
  const [sending, setSending] = useState(false);
  const { failure, run } = useAction();
  const decide = async (approved: boolean) => {
    setSending(true);
    if (await run(async () => workflows?.decide(id, record.step, record.round, approved, note))) forgetNote();
    setSending(false);
  };
  return (
    <div className="p-decision p-stack">
      {failure && <Notice kind="danger" title={failure.code === "internal" ? failure.message : word(failure)} />}
      <Field label={t("runs.note")} hint={t("runs.noteHint")}>
        {(control) => (
          <Textarea
            {...control}
            rows={3}
            maxLength={20000}
            value={note}
            onChange={({ target }) => setNote(target.value)}
          />
        )}
      </Field>
      <div className="p-row">
        <Button small variant="primary" disabled={sending} onClick={() => void decide(true)}>
          {t("runs.approve")}
        </Button>
        <Button small disabled={sending || note.trim() === ""} onClick={() => void decide(false)}>
          {t("runs.giveBack")}
        </Button>
      </div>
    </div>
  );
}
